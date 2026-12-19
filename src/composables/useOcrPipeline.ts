import { Ref, ref, nextTick } from 'vue'
import type { IngredientHighlight, OcrWord, HighlightBox } from '@/types/Ingredient'
import { extractIonColor } from '@/utils/ingredientHelpers'
import { supabase, invokeFunction } from '@/plugins/supabaseClient'
import { deviceIdHeaders } from '@/utils/deviceIdHeader'
import { GuestScanRefusedError, guestRefusalLogReason, guestScanRefusalFromError, isGuestScanRefusedError } from '@/utils/guestScanRefusal'
import { ActivityLogService } from '@/services/ActivityLogService'
import { nameAboveIngredientsText } from '@/utils/liveProductName'

export interface BlacklistPattern {
    pattern: string
}

export interface OcrPipelineOptions {
    allHighlights: Ref<IngredientHighlight[]>
    blacklistPatterns: Ref<RegExp[]>
    incrementDisclaimerCount?: () => void   // <-- make optional
    incrementUsageCount: () => number
    fetchHighlightsWithCache: (force?: boolean) => Promise<{
        highlights: IngredientHighlight[]
        blacklist: { pattern: string }[]
    } | null>
    setError: (msg: string) => void
    t: (key: string) => string
}

export default function useOcrPipeline(options: OcrPipelineOptions) {
    // 🛡️ Safety Guard: Ensure options object exists
    if (!options) {
        console.error("❌ [OcrPipeline] Options object is missing!");
        return {} as any;
    }

    const {
        allHighlights,
        blacklistPatterns,
        incrementDisclaimerCount,
        incrementUsageCount = () => 0,
        fetchHighlightsWithCache = async () => null,
        setError = (msg: string) => console.error(msg),
    } = options;

    // ✅ Defensive check for translation function
    const t = typeof options.t === 'function' ? options.t : (key: string) => {
        console.warn(`⚠️ [OcrPipeline] Translation function 't' is missing. Returning key: ${key}`);
        return key;
    };


    const ingredientHighlights = ref<IngredientHighlight[]>([])
    const ingredientsTextZh = ref('')
    const autoStatus = ref('')
    const productName = ref('')
    const ingredientsText = ref('')
    const detectedLanguage = ref<'chinese' | 'english' | 'mixed' | 'unknown'>('unknown')
    const ocrRawText = ref('')
    // 📍 raw OCR words (with pixel-space bounding boxes) for the exact image sent to Vision,
    // plus that image's pixel dimensions so callers can scale boxes onto whatever size it's displayed at
    const ocrWords = ref<OcrWord[]>([])
    const ocrImageWidth = ref(0)
    const ocrImageHeight = ref(0)
    const progress = ref(0)
    const progressLabel = ref(t('scanIngredients.progress.initializing'))

    function normalizeIngredients(text: string): string {
        return text
            // Existing normalizations
            .replace(/起士[\s,]+粉/g, "起士粉")
            .replace(/奶[\s,]+精/g, "奶精")
            .replace(/味[\s,]+醂/g, "味醂")
            .replace(/牛[\s,]+奶/g, "牛奶")
            .replace(/豬[\s,]+油/g, "豬油")
            .replace(/雞[\s,]+精/g, "雞精")

            // 🔧 New typo corrections for OCR errors
            .replace(/起土/g, "起士")   // soil → scholar
            .replace(/土\s*粉/g, "士粉") // fix 起土 粉 → 起士粉
    }

    function normalizeEnglishIngredients(text: string): string {
        return text
            .replace(/\s*[,，]\s*/g, ', ') // normalize commas
            .replace(/\s*[:：]\s*/g, ': ') // normalize colons
            .replace(/\s{2,}/g, ' ')       // remove extra spaces
            .replace(/；/g, ';')
            .replace(/\( /g, '(')
            .replace(/ \)/g, ')')
            .trim();
    }

    async function runOcr(file: File) {
        try {
            if (incrementDisclaimerCount) incrementDisclaimerCount();

            progress.value = 0.05
            progressLabel.value = t('scanIngredients.progress.loadingDb')

            // ✅ Load highlights + blacklist
            const data = await fetchHighlightsWithCache();
            if (data) {
                allHighlights.value = data.highlights;
                blacklistPatterns.value = data.blacklist.map(
                    b => new RegExp(b.pattern, 'gi')
                );
            }

            // ✅ OCR
            progress.value = 0.15
            progressLabel.value = t('scanIngredients.progress.runningOcr')

            const { text: rawText, translatedText: translatedFull, words, imageWidth, imageHeight } = await extractTextFromImage(file);
            if (!rawText || !rawText.trim()) {
                return setError('OCR failed to detect any text.');
            }
            let raw = rawText;
            ocrRawText.value = raw || ''
            ocrWords.value = words || []
            ocrImageWidth.value = imageWidth || 0
            ocrImageHeight.value = imageHeight || 0

            progress.value = 0.30
            progressLabel.value = t('scanIngredients.progress.detectingLang')

            detectedLanguage.value = detectLanguage(raw);

            let translated = '';
            let cleanedZh = raw;
            let ingredientsOnlyZh = '';

            progress.value = 0.40
            progressLabel.value = t('scanIngredients.progress.cleaningText')

            if (detectedLanguage.value === 'english') {
                // ✅ Already English → no need to clean Chinese
                translated = raw;
                // 🟢 Extract product name directly from the raw English text
                // (previously only ran in the Chinese/mixed branch below, so
                // English labels never got a name suggestion at all)
                productName.value = extractProductName(raw) || '';
            } else {
                // ✅ Normalize and clean
                raw = normalizeIngredients(raw);
                cleanedZh = normalizeIngredients(cleanChineseOcrText(raw));

                if (!cleanedZh.trim()) {
                    return setError(t('scanIngredients.errors.noIngredients'));
                }

                // 🧹 Extract ingredients-only before translation
                ingredientsOnlyZh = stripToIngredientsOnly(cleanedZh);

                progress.value = 0.55
                progressLabel.value = t('scanIngredients.progress.translating')

                const translatedFullNormalized = normalizeEnglishIngredients(translatedFull);

                const resClean = await translateToEnglish(ingredientsOnlyZh);
                const translatedClean = resClean ? normalizeEnglishIngredients(resClean) : '';

                // Determine final translated ingredients string
                if (translatedClean && translatedClean.length > 5) {
                    translated = translatedClean;
                } else {
                    console.warn('⚠️ [OcrPipeline] Cleaned translation was empty or too short. Extracting from full translation.');
                    translated = translatedFull;
                    // Note: cleanTranslatedIngredients will be called later on this
                }

                // 🟢 Extract product name from full translation
                productName.value = extractProductName(translatedFullNormalized) || '';
            }

            // No "品名:" line: Taiwanese labels often print the name right above the ingredients.
            if (!productName.value) productName.value = nameAboveIngredientsText(rawText)

            progress.value = 0.70
            progressLabel.value = t('scanIngredients.progress.extractingIng')

            // ℹ️ No literal "ingredients"/"成分" header found anywhere in the OCR
            // text — the photo almost certainly isn't an ingredients label (e.g. a
            // screenshot or an unrelated part of the packaging). Treat this as a
            // failed detection instead of silently handing back whatever text was
            // captured, so callers can fall back to manual entry.
            const ingKeywords = /(ingredient|成分|成份|配料|原料|內容物|内容物|材料)/i;
            if (!ingKeywords.test(raw) && !ingKeywords.test(translated)) {
                console.warn('⚠️ [OcrPipeline] No ingredient keyword found in OCR text — treating as a failed detection.');
                ingredientsText.value = '';
                ingredientsTextZh.value = '';
                return setError(t('scanIngredients.errors.noIngredients'));
            }

            // ✅ Save Chinese ingredients ONLY if OCR is Chinese / Mixed
            if (detectedLanguage.value === 'chinese' || detectedLanguage.value === 'mixed') {
                ingredientsTextZh.value =
                    ingredientsOnlyZh || stripToIngredientsOnly(cleanedZh);
            } else {
                // 🔒 English-only OCR → never populate Chinese field
                ingredientsTextZh.value = '';
            }

            // ✅ Clean translated English
            ingredientsText.value = cleanTranslatedIngredients(translated)
                .replace(/^(ingredients)[:：]?\s*/i, '')
                .trim();

            await nextTick();

            progress.value = 0.85
            progressLabel.value = t('scanIngredients.progress.matchingIng')

            await recheckHighlightsSmart();

            progress.value = 0.95
            progressLabel.value = t('scanIngredients.progress.finalizing')

            const count = incrementUsageCount();
            if (count >= 1) {
                const fresh = await fetchHighlightsWithCache(true);
                if (fresh) {
                    allHighlights.value = fresh.highlights;
                    blacklistPatterns.value = fresh.blacklist.map(
                        row => new RegExp(row.pattern, 'gi')
                    );
                }
            }

            progress.value = 1
        } catch (e: any) {

            console.error("❌ OCR pipeline error:", e);

            progress.value = 0
            progressLabel.value = t('scanIngredients.progress.failed')

            // A guest refusal is not an error message to show: the scan screen handles it.
            if (isGuestScanRefusedError(e)) throw e

            // if the error already has a message, keep it
            const message = e?.message || t('scanIngredients.errors.ocrFailed');
            setError(message);

            // rethrow so outer layers (useOcrService / confirmCrop) can react properly
            throw e;
        }
    }


    function stripToIngredientsOnly(text: string): string {
        if (!text) return '';

        // 🧭 Start at the first occurrence of 'Ingredients:' or '成份:'
        const startMatch = text.match(/(成分|成份|配料|原料|材料|內容物|ingredients?)[:：]?/i);
        if (!startMatch) return text;

        let stripped = text.slice(startMatch.index! + startMatch[0].length);

        // ⛔ Stop before non-ingredient sections
        // Improved: Don't stop if the match is too early (likely part of the title or immediately following the keyword)
        const stopRegex = /(過敏原|有效日期|製造日期|保存方法|保存期限|淨重|原產地|進口商|地址|營養標示|營養成分|熱量|nutrition facts|nutrition information|expiration|storage|origin|importer|address)/gi;

        let match;
        let cutIndex = -1;
        while ((match = stopRegex.exec(stripped)) !== null) {
            const hit = match[0];
            // Check if it's a header like "Nutrition Info" (營養標示). 
            // We look at the substring starting at the match.
            const context = stripped.slice(match.index, match.index + 20);
            const isHeader = /(營養標示|營養成分|營養信息|nutrition\s*(information|facts|label)|amount\s*per\s*serving)/i.test(context);

            if (match.index < 40 && isHeader) {
                continue;
            }
            cutIndex = match.index;
            break;
        }

        if (cutIndex !== -1) {
            stripped = stripped.slice(0, cutIndex);
        }

        // 🧽 Final cleanup
        return stripped.trim().replace(/^[·•*+,，]+|[·•*+,，]+$/g, '');
    }

    function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
        return new Promise((resolve, reject) => {
            const timer = setTimeout(() => reject(new Error('timeout')), ms)
            promise
                .then((value) => {
                    clearTimeout(timer)
                    resolve(value)
                })
                .catch((err) => {
                    clearTimeout(timer)
                    reject(err)
                })
        })
    }

    function getImageDimensions(file: File): Promise<{ width: number; height: number }> {
        return new Promise((resolve, reject) => {
            const img = new Image()
            const url = URL.createObjectURL(file)
            img.onload = () => {
                URL.revokeObjectURL(url)
                resolve({ width: img.naturalWidth, height: img.naturalHeight })
            }
            img.onerror = (err) => {
                URL.revokeObjectURL(url)
                reject(err)
            }
            img.src = url
        })
    }

    async function extractTextFromImage(file: File) {
        try {
            const base64 = await fileToBase64(file)
            const headers = await deviceIdHeaders()
            const [res, dims] = await Promise.all([
                withTimeout(
                    invokeFunction('google-ocr', {
                        body: { imageBase64: base64, translate: true },
                        headers
                    }),
                    20000
                ),
                getImageDimensions(file).catch(() => ({ width: 0, height: 0 }))
            ])
            const { data, error } = res
            // A guest with no free scan left (429) or a server that cannot tell (503): stop here,
            // the scan screen decides what to show.
            const refusal = error ? await guestScanRefusalFromError(error) : null
            if (refusal) throw new GuestScanRefusedError(refusal, 'google-ocr')
            if (error || !data) {
                setError(`OCR failed: ${error?.message || 'Google OCR server error'}`)
                return { text: '', translatedText: '', words: [] as OcrWord[], imageWidth: 0, imageHeight: 0 }
            }

            const text = data.text || ''
            let translatedText = data.translatedText || ''
            const words: OcrWord[] = Array.isArray(data.words) ? data.words : []

            // Fallback for translation if google-ocr returned text but no translation
            if (text.trim() && !translatedText.trim()) {
                console.warn("⚠️ [OcrPipeline] Falling back to manual translation for full text");
                translatedText = await translateToEnglish(text) || '';
            }

            return {
                text,
                translatedText,
                words,
                imageWidth: dims.width,
                imageHeight: dims.height
            }
        } catch (e: any) {
            if (isGuestScanRefusedError(e)) throw e
            if (e.message === 'timeout') {
                setError('OCR server is busy, please try again later.')
            } else {
                setError('Failed to connect to OCR server. Please try again later.')
            }
            console.error('❌ [OcrPipeline] OCR request failed:', e)
            return { text: '', translatedText: '', words: [] as OcrWord[], imageWidth: 0, imageHeight: 0 }
        }
    }

    function fileToBase64(file: File): Promise<string> {
        return new Promise((resolve, reject) => {
            const reader = new FileReader()
            reader.onload = () => {
                const result = reader.result as string
                resolve(result.split(',')[1])
            }
            reader.onerror = reject
            reader.readAsDataURL(file)
        })
    }

    async function translateToEnglish(text: string, attempt = 1): Promise<string | null> {
        try {
            // 1. Try secure Edge Function first
            const headers = await deviceIdHeaders()
            const { data, error } = await withTimeout(
                invokeFunction('google-translate', {
                    body: { text, target: 'en' },
                    headers
                }),
                12000
            );

            // A guest's translation was refused after their OCR succeeded: keep the scan. Return no
            // translation (no retry) so the caller falls back to the OCR-provided text, as for any
            // failed translation.
            const refusal = error ? await guestScanRefusalFromError(error) : null
            if (refusal) {
                ActivityLogService.log('guest_scan_blocked', { reason: guestRefusalLogReason(refusal), stage: 'translate' })
                return null
            }
            if (error || !data) {
                throw new Error(error?.message || 'Empty translation');
            }
            return data.translatedText;
        } catch (e: any) {
            if (attempt < 2 && e.message !== 'timeout') {
                console.warn(`Retrying translation (attempt ${attempt + 1})...`);
                return translateToEnglish(text, attempt + 1);
            }
            console.error("❌ [OcrPipeline] Translation failed:", e);
            setError('Translation server failed.');
            return null;
        }
    }

    function cleanChineseOcrText(text: string): string {
        let cleaned = text
            .replace(/\r?\n+/g, ', ')
            .replace(/[。、．]/g, ',')
            .replace(/\s{2,}/g, ' ')
            .replace(/品\s*,?\s*名/gi, '品名')
            .replace(/成\s*,?\s*分/gi, '成分')

        cleaned = cleaned.replace(/(品名[:：][^,，]*)原料[:：]/gi, '$1, Ingredients: ')
        cleaned = cleaned.replace(/(成分|配料|原料|材料|内容物|內容物)[:：]/gi, 'Ingredients: ')
        cleaned = cleaned.replace(/品名[:：]/gi, 'Product name: ')
        cleaned = cleaned.replace(/,\s*,+/g, ', ').replace(/^,|,$/g, '')


        // ✅ Apply blacklist *only* outside ingredients
        const [beforeIng, afterIng] = cleaned.split(/Ingredients:/i)
        const safeAfter = afterIng || ''

        // 🚫 skip blacklist for ingredient section
        // only run it on the part BEFORE "Ingredients:"
        let safeBefore = beforeIng || ''
        for (const pattern of blacklistPatterns.value) {
            const matches = safeBefore.match(pattern)
            if (matches && matches.length) {
                console.warn("🧨 Blacklist pattern triggered:", pattern)
                console.warn("   Removed fragment(s):", matches)
            }

            const newCleaned = safeBefore.replace(pattern, '').trim()

            // Only keep if something remains (avoid erasing entire text accidentally)
            if (newCleaned.length > 5) {
                safeBefore = newCleaned
            }
        }

        cleaned = safeBefore + (afterIng ? 'Ingredients: ' + safeAfter : '')
        return cleaned.trim()
    }


    function toProperCase(s: string) {
        return s.replace(/\w\S*/g, (txt) => txt[0].toUpperCase() + txt.slice(1).toLowerCase())
    }

    function cleanTranslatedIngredients(text: string): string {
        // 1️⃣ Cut everything before "ingredients:"
        const idx = text.toLowerCase().indexOf('ingredients:');
        let extracted = idx !== -1 ? text.substring(idx + 'ingredients:'.length).trim() : text;

        // 2️⃣ Normalize whitespace & newlines
        extracted = extracted.replace(/\n+/g, ', ').replace(/\s{2,}/g, ' ');

        // 3️⃣ Apply blacklist patterns from DB
        blacklistPatterns.value.forEach((pattern) => {
            const newExtracted = extracted.replace(pattern, '').trim();
            if (newExtracted.length > 5) {
                extracted = newExtracted;
            }
        });

        // 4️⃣ Split and normalize
        let parts = extracted
            .split(',')
            .map((p) => p.trim())
            .filter(Boolean);

        // 5️⃣ Expand compound ingredients inside ()
        const expanded: string[] = [];
        for (const p of parts) {
            expanded.push(...expandCompoundIngredients(p));
        }
        parts = expanded;

        // 6️⃣ Remove weight-only items like "250ml", "1kg"
        parts = parts.filter((p) => !/^\d+\s*(g|kg|ml|毫升|公克)$/i.test(p));

        // 7️⃣ Guard: if first item looks like product name (title-case + digits), drop it
        if (parts.length && /^[A-Z][a-z]+.*\d+.*$/i.test(parts[0])) {
            parts.shift();
        }

        // 8️⃣ Remove incomplete junk like "(", ")", ","
        parts = parts.filter((p) => !/^[(),]+$/.test(p));

        // 9️⃣ Join back, ProperCase each, remove trailing junk
        return parts
            .map(toProperCase)
            .join(', ')
            .replace(/[\s,]+$/g, '')   // trim trailing commas/spaces
            .replace(/\(\s*$/g, '');   // trim dangling "("
    }


    function extractProductName(text: string): string {
        const normalized = text
            .replace(/：/g, ':')
            .replace(/\u3000/g, ' ')
            .replace(/\s+/g, ' ')
            .trim();

        const clean = (s: string) =>
            toProperCase(
                s.replace(/[™®©]+/g, '')
                    .replace(/\*+$/g, '')
                    .trim()
            );

        // ✅ First try: regex capture
        const m1 = /(product\s*name|product|name|item|品名|品項)\s*:?(.+?)(?=\s*(ingredients?\s*:|$|[.;\n\r]))/i.exec(normalized);
        if (m1?.[2]) {
            const candidate = clean(m1[2]);
            if (candidate.length > 1) {
                return candidate;
            }
        }

        // ✅ Second try: manual keyword search (fallback)
        const lower = normalized.toLowerCase();
        const nameKeywords = ['product name', 'name:', 'item:', '品名', '品項'];

        for (const keyword of nameKeywords) {
            const idx = lower.indexOf(keyword);
            if (idx !== -1) {
                let remainder = normalized.substring(idx + keyword.length).trim();

                remainder = remainder
                    .split(/ingredients?:/i)[0]
                    .split(/[,(\n]/)[0]
                    .replace(/[:：]/g, '')
                    .trim();

                if (remainder.length > 1) {
                    const candidate = clean(remainder);
                    console.log("🏷 Extracted Product Name (fallback):", candidate);
                    return candidate;
                }
            }
        }

        console.warn("⚠️ Product name could not be extracted from OCR text.");
        return '';
    }


    function detectLanguage(text: string): 'chinese' | 'english' | 'mixed' | 'unknown' {
        if (!text) return 'unknown'
        const hasChinese = /[\u4e00-\u9fff]/.test(text)
        const hasEnglish = /[a-zA-Z]/.test(text)
        if (hasChinese && hasEnglish) return 'mixed'
        if (hasChinese) return 'chinese'
        if (hasEnglish) return 'english'
        return 'unknown'
    }

    async function recheckHighlightsSmart() {
        const found: IngredientHighlight[] = []

        ingredientsTextZh.value = normalizeIngredients(ingredientsTextZh.value);
        ingredientsText.value = normalizeEnglishIngredients(ingredientsText.value);

        if (ingredientsTextZh.value?.trim()) {
            await recheckHighlights(ingredientsTextZh.value)
            found.push(...ingredientHighlights.value)
        }

        if (ingredientsText.value?.trim()) {
            await recheckHighlights(ingredientsText.value)
            found.push(...ingredientHighlights.value)
        }

        // Deduplicate by keyword, preferring whichever occurrence has a located
        // image box (a later pass with no box shouldn't clobber an earlier one that has one)
        const unique = new Map<string, IngredientHighlight>()
        for (const f of found) {
            const existing = unique.get(f.keyword)
            if (!existing || (!existing.boxes?.length && f.boxes?.length)) {
                unique.set(f.keyword, f)
            }
        }

        ingredientHighlights.value = Array.from(unique.values())

        // Status logic (union)
        const hasHaram = ingredientHighlights.value.some(h => extractIonColor(h.color) === 'danger')
        const hasSyubhah = ingredientHighlights.value.some(h => extractIonColor(h.color) === 'warning')

        const hasIngredients =
            !!ingredientsTextZh.value?.trim() ||
            !!ingredientsText.value?.trim()

        // Prioritize detection
        if (!hasIngredients) {
            autoStatus.value = 'No ingredients detected';
        } else if (hasHaram) {
            autoStatus.value = 'Haram';
        } else if (hasSyubhah) {
            autoStatus.value = 'Syubhah';
        } else {
            autoStatus.value = 'Muslim-friendly'; // ingredients exist but none flagged
        }


    }

    function expandCompoundIngredients(text: string): string[] {
        const compoundPattern = /([\u4e00-\u9fa5A-Za-z]+)\s*\(([^)]+)\)/g;
        const results: string[] = [];

        let match;
        while ((match = compoundPattern.exec(text)) !== null) {
            const subIngredients = match[2].split(/[、,]/).map(s => s.trim());

            // Instead of pushing compoundName (which causes false warning),
            // push only its sub-ingredients
            results.push(...subIngredients);
        }

        return results.length > 0 ? results : [text];
    }

    // 📍 Locate the OCR word(s) a matched keyword variant came from, so we can
    // draw a highlight box on the source image. Works purely off the raw
    // OCR words (untouched by cleaning/translation) — matches found only via
    // translated text with no counterpart among the original words simply
    // return no boxes, which callers treat as "can't highlight this one".
    function normalizeForBoxMatch(s: string, isLatin: boolean): string {
        return isLatin
            ? s.replace(/[^a-z0-9]/gi, '').toLowerCase()
            : s.replace(/[,\s]/g, '')
    }

    function mergeWordBoxes(words: OcrWord[]): HighlightBox | null {
        let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity
        for (const w of words) {
            for (const v of w.vertices || []) {
                minX = Math.min(minX, v.x)
                minY = Math.min(minY, v.y)
                maxX = Math.max(maxX, v.x)
                maxY = Math.max(maxY, v.y)
            }
        }
        if (!isFinite(minX) || !isFinite(minY) || !isFinite(maxX) || !isFinite(maxY)) return null
        return { x: minX, y: minY, width: maxX - minX, height: maxY - minY }
    }

    function findWordBoxes(variant: string, words: OcrWord[]): HighlightBox[] {
        if (!variant.trim() || !words.length) return []

        const isLatin = /^[a-z0-9\s\-'".,()]+$/i.test(variant.trim())
        const target = normalizeForBoxMatch(variant, isLatin)
        if (!target) return []

        // Concatenate all normalized word text into one string, remembering each
        // word's [start, end) character range within it. Then locate the target via
        // indexOf — an exact substring search, immune to the "growing window happens
        // to contain the target via an unrelated prefix" failure mode a greedy
        // window-growth approach would have.
        let fullText = ''
        const spans: { start: number; end: number; wordIndex: number }[] = []
        words.forEach((w, i) => {
            const norm = normalizeForBoxMatch(w.description || '', isLatin)
            if (!norm) return
            spans.push({ start: fullText.length, end: fullText.length + norm.length, wordIndex: i })
            fullText += norm
        })

        const boxes: HighlightBox[] = []
        let searchFrom = 0
        while (boxes.length < 5) {
            const matchStart = fullText.indexOf(target, searchFrom)
            if (matchStart === -1) break
            const matchEnd = matchStart + target.length

            const matchedIndexes = spans
                .filter(s => s.start < matchEnd && s.end > matchStart)
                .map(s => s.wordIndex)

            if (matchedIndexes.length) {
                const box = mergeWordBoxes(matchedIndexes.map(i => words[i]))
                if (box) boxes.push(box)
            }
            searchFrom = matchEnd
        }
        return boxes
    }

    const checkingIngredients = ref(false)

    async function recheckHighlights(raw: string = ingredientsTextZh.value) {
        const lang = detectedLanguage.value;

        const isEnglish = lang === 'english';
        const isChinese = lang === 'chinese';

        checkingIngredients.value = true
        try {
            const text = raw.trim()
            if (!text || !allHighlights.value.length) {
                ingredientHighlights.value = []
                autoStatus.value = ''
                return
            }

            const parts = raw.split(/\s*,\s*/).map(x => x.trim()).filter(Boolean)

            const highlights = [...allHighlights.value].sort((a, b) => b.keyword.length - a.keyword.length)
            const found: IngredientHighlight[] = []

            for (const part of parts) {
                // 👇 normalize the ingredient part to lowercase, remove commas/spaces
                const normalized =
                    isEnglish
                        ? part.replace(/[^a-z0-9]/gi, "").toLowerCase()
                        : part.replace(/[,\s]/g, ""); // KEEP Chinese characters


                for (const h of highlights) {
                    let variants: string[] = [];

                    if (isEnglish) {
                        variants = h.keyword?.split("|").map(v => v.trim()) ?? [];
                    } else if (isChinese) {
                        variants = h.keyword_zh?.split("|").map(v => v.trim()) ?? [];
                    } else {
                        // mixed → match both EN + ZH
                        variants = [
                            ...(h.keyword?.split("|") ?? []),
                            ...(h.keyword_zh?.split("|") ?? [])
                        ].map(v => v.trim());
                    }

                    for (const variant of variants) {
                        // 👇 normalize the highlight keyword too
                        const normVariant =
                            isEnglish
                                ? variant.replace(/[^a-z0-9]/gi, "").toLowerCase()
                                : variant.replace(/[,\s]/g, "");


                        let isMatch = false;

                        try {
                            if (/[[\]|\\]/.test(variant)) {
                                // treat as regex
                                const regex = new RegExp(variant, "i"); // already case-insensitive
                                isMatch = regex.test(normalized);
                            } else {
                                // plain substring, lowercase match
                                isMatch = normalized.includes(normVariant);
                            }
                        } catch (e) {
                            console.warn("⚠️ Invalid regex in keyword:", variant, e);
                        }

                        if (isMatch) {
                            if ([...found].some(f => f.matchedVariant && f.matchedVariant.includes(normVariant))) {
                                continue;
                            }
                            let boxes: HighlightBox[] = [];
                            try {
                                boxes = findWordBoxes(variant, ocrWords.value);
                            } catch (e) {
                                console.warn('⚠️ [OcrPipeline] Box lookup failed for variant:', variant, e);
                            }
                            found.push({ ...h, matchedVariant: variant, boxes });
                        }
                    }
                }
            }

            ingredientHighlights.value = found

            // Status logic
            const hasHaram = found.some(h => extractIonColor(h.color) === 'danger')
            const hasSyubhah = found.some(h => extractIonColor(h.color) === 'warning')
            autoStatus.value = hasHaram ? 'Haram' : hasSyubhah ? 'Syubhah' : 'Muslim-friendly'
        } finally {
            checkingIngredients.value = false
        }
    }

    return {
        runOcr,
        recheckHighlights,
        recheckHighlightsSmart,
        ingredientHighlights,
        ingredientsTextZh,
        autoStatus,
        productName,
        ingredientsText,
        checkingIngredients,
        detectedLanguage,
        cleanChineseOcrText,
        // Exposed for the admin OCR re-check composable, which needs the raw
        // low-level primitives (not the full contributor-facing runOcr flow)
        // to run an opt-in front-photo name check.
        extractTextFromImage,
        translateToEnglish,
        extractProductName,
        detectLanguage,
        ocrRawText,
        ocrWords,
        ocrImageWidth,
        ocrImageHeight,
        progress,
        progressLabel
    }
}
