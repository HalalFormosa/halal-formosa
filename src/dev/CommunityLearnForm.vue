<!-- PREVIEW ONLY: a community manager adds courses and articles. Never in a release. -->
<template>
  <ion-page>
    <ion-header>
      <app-header title="Courses and articles" :showBack="true" :backRoute="`/community/${route.params.slug}`" icon="none" />
    </ion-header>
    <ion-content class="ion-padding">
      <p v-if="!community" class="hint">Loading…</p>
      <p v-else-if="!community.can_manage" class="hint">Only this community's managers can add courses and articles.</p>

      <template v-else>
        <div v-if="draft">
          <p class="hint">Preview. Nothing is saved until you publish.</p>
          <div v-if="draft.lessons" class="player">
            <iframe :key="draft.lessons[shown].video_id" :src="`https://www.youtube.com/embed/${draft.lessons[shown].video_id}?playsinline=1&rel=0`" referrerpolicy="strict-origin-when-cross-origin" allow="encrypted-media; picture-in-picture; fullscreen" allowfullscreen></iframe>
          </div>
          <h1>{{ form.title || 'Untitled' }}</h1>
          <p class="by"><img :src="community.logo_url || '/placeholders/image.svg'" alt="" />By {{ community.name }}</p>
          <p v-if="form.description" class="about">{{ form.description }}</p>
          <template v-if="draft.lessons">
            <button v-for="(l, i) in draft.lessons" :key="i" type="button" class="row lesson" :class="{ on: i === shown }" @click="shown = i">
              <b>{{ i + 1 }}. {{ l.title }}</b>
            </button>
          </template>
          <div v-else class="learn-text" v-html="draft.html"></div>
          <ion-button expand="block" fill="outline" color="carrot" @click="draft = null">Back to editing</ion-button>
          <ion-button expand="block" color="carrot" :disabled="saving" @click="save">{{ form.id ? 'Save changes' : 'Publish' }}</ion-button>
        </div>

        <template v-else>
        <ion-segment v-model="form.kind" color="carrot" :disabled="!!form.id">
          <ion-segment-button value="course">Course</ion-segment-button>
          <ion-segment-button value="article">Article</ion-segment-button>
        </ion-segment>

        <label>Title<input v-model="form.title" maxlength="200" /></label>
        <label>Short description<textarea v-model="form.description" rows="2" maxlength="1000"></textarea></label>

        <label v-if="form.kind === 'course'">
          Lessons, one per line: lesson title, then the YouTube link
          <textarea v-model="form.lessons" rows="6" placeholder="Lesson 1: What is Islam https://youtu.be/..."></textarea>
        </label>
        <label v-else>
          Article
          <textarea v-model="form.body" rows="12" maxlength="50000" placeholder="Write here. Leave an empty line between paragraphs."></textarea>
        </label>

        <p v-if="problem" class="problem">{{ problem }}</p>
        <ion-button expand="block" fill="outline" color="carrot" @click="preview">Preview</ion-button>
        <ion-button expand="block" color="carrot" :disabled="saving" @click="save">{{ form.id ? 'Save changes' : 'Publish' }}</ion-button>
        <ion-button v-if="form.id" expand="block" fill="clear" color="medium" @click="reset">Cancel editing</ion-button>
        <p class="hint">Your first course and first article are checked by Halal Formosa before they appear. Only share videos and writing you have the right to use.</p>
        <p class="hint">Already have your own website with many courses? Contact us for technical guidance on connecting it by API.</p>

        <h2 v-if="items.length">Added</h2>
        <div v-for="item in items" :key="item.id" class="row">
          <div>
            <b>{{ item.title }}</b>
            <span>{{ item.kind === 'course' ? 'Course' : 'Article' }} · {{ STATUS[item.status] }}</span>
          </div>
          <ion-button fill="clear" color="carrot" @click="edit(item)">Edit</ion-button>
          <ion-button fill="clear" color="danger" @click="remove(item)">Delete</ion-button>
        </div>
        </template>
      </template>
    </ion-content>
  </ion-page>
</template>

<script setup lang="ts">
import { reactive, ref } from 'vue'
import { useRoute } from 'vue-router'
import { IonPage, IonHeader, IonContent, IonButton, IonSegment, IonSegmentButton, alertController, onIonViewWillEnter, onIonViewWillLeave } from '@ionic/vue'
import AppHeader from '@/components/AppHeader.vue'
import { EventsService } from '@/services/EventsService'
import { supabase } from '@/plugins/supabaseClient'
import type { CommunityPage } from '@/types/Events'
import { listLearn, youtubeId, type LearnItem, type LearnLesson } from './communityLearn'
import { toHtml } from './articleHtml'
import './articleText.css'

const STATUS = { pending: 'waiting for approval', published: 'published', hidden: 'hidden by Halal Formosa' }

const route = useRoute()
const community = ref<CommunityPage | null>(null)
const items = ref<LearnItem[]>([])
const saving = ref(false)
const problem = ref('')
const blank = () => ({ id: '', kind: 'course' as 'course' | 'article', title: '', description: '', body: '', lessons: '' })
const form = reactive(blank())
const reset = () => { Object.assign(form, blank()); problem.value = '' }

async function load() {
  community.value = await EventsService.getCommunity(String(route.params.slug))
  if (community.value?.can_manage) items.value = await listLearn({ communityId: community.value.id })
}

// Each line: "title https://youtu.be/…". A line with only a link is named by its position.
function parseLessons(): LearnLesson[] | string {
  const lines = form.lessons.split('\n').map(l => l.trim()).filter(Boolean)
  if (!lines.length) return 'Add at least one lesson.'
  if (lines.length > 60) return 'A course can have up to 60 lessons.'
  const lessons: LearnLesson[] = []
  for (const [i, line] of lines.entries()) {
    const url = line.match(/https?:\/\/\S+/)?.[0]
    const video = url && youtubeId(url)
    if (!video) return `Lesson ${i + 1} needs a YouTube link.`
    lessons.push({ title: line.replace(url, '').replace(/[\s|:-]+$/, '').trim().slice(0, 200) || `Lesson ${i + 1}`, video_id: video })
  }
  return lessons
}

const draft = ref<{ lessons: LearnLesson[] | null; html: string } | null>(null)
const shown = ref(0)
function preview() {
  problem.value = ''
  if (form.kind === 'course') {
    const parsed = parseLessons()
    if (typeof parsed === 'string') { problem.value = parsed; return }
    shown.value = 0
    draft.value = { lessons: parsed, html: '' }
  } else if (!form.body.trim()) problem.value = 'Write the article first.'
  else draft.value = { lessons: null, html: toHtml(form.body) }
}

async function save() {
  problem.value = ''
  if (!form.title.trim()) { problem.value = 'Add a title.'; return }
  let lessons: LearnLesson[] | null = null
  if (form.kind === 'course') {
    const parsed = parseLessons()
    if (typeof parsed === 'string') { problem.value = parsed; return }
    lessons = parsed
  } else if (!form.body.trim()) { problem.value = 'Write the article first.'; return }

  saving.value = true
  const row = {
    community_id: community.value!.id, kind: form.kind, title: form.title.trim(),
    description: form.description.trim() || null, body: form.kind === 'article' ? form.body.trim() : null, lessons,
  }
  const { error } = form.id
    ? await supabase.from('learn_items').update(row).eq('id', form.id)
    : await supabase.from('learn_items').insert(row)
  saving.value = false
  if (error) { draft.value = null; problem.value = `Could not save: ${error.message}`; return }
  draft.value = null
  reset()
  await load()
}

function edit(item: LearnItem) {
  Object.assign(form, {
    id: item.id, kind: item.kind, title: item.title, description: item.description ?? '', body: item.body ?? '',
    lessons: (item.lessons ?? []).map(l => `${l.title} https://youtu.be/${l.video_id}`).join('\n'),
  })
}

async function remove(item: LearnItem) {
  const alert = await alertController.create({
    header: 'Delete?', message: item.title,
    buttons: [{ text: 'Cancel', role: 'cancel' }, { text: 'Delete', role: 'destructive' }],
  })
  await alert.present()
  if ((await alert.onDidDismiss()).role !== 'destructive') return
  const { error } = await supabase.from('learn_items').delete().eq('id', item.id)
  if (error) problem.value = `Could not delete: ${error.message}`
  else await load()
}

onIonViewWillEnter(load)
// Stop a preview video when leaving.
onIonViewWillLeave(() => { draft.value = null })
</script>

<style scoped>
label { display: flex; flex-direction: column; gap: 6px; margin-top: 14px; font-size: 13px; font-weight: 700; color: var(--ion-color-dark); }
input, textarea { box-sizing: border-box; width: 100%; padding: 12px; font: inherit; font-weight: 400; color: var(--ion-color-dark); background: var(--card-bg); border: 1px solid var(--card-border); border-radius: 12px; }
.hint { font-size: 12px; line-height: 1.5; color: var(--hf-muted-text); }
.player { aspect-ratio: 16 / 9; background: #000; }
.player iframe { width: 100%; height: 100%; border: 0; }
h1 { margin: 12px 0 8px; font-size: 20px; font-weight: 800; color: var(--ion-color-dark); }
.by { display: flex; align-items: center; gap: 6px; font-size: 12px; font-weight: 700; color: var(--hf-muted-text); }
.by img { width: 20px; height: 20px; border-radius: 5px; background: #fff; }
.about { font-size: 13px; line-height: 1.6; white-space: pre-line; color: var(--hf-muted-text); }
.lesson { width: 100%; text-align: left; font: inherit; }
.lesson.on { border-color: var(--ion-color-carrot); }
.problem { font-size: 13px; color: var(--ion-color-danger); }
h2 { margin: 20px 0 10px; font-size: 13px; font-weight: 800; text-transform: uppercase; letter-spacing: 0.05em; color: var(--ion-color-carrot); }
.row { display: flex; align-items: center; gap: 4px; padding: 10px 12px; margin-bottom: 8px; background: var(--card-bg); border: 1px solid var(--card-border); border-radius: 16px; }
.row div { display: flex; flex: 1; flex-direction: column; gap: 4px; min-width: 0; }
.row b { font-size: 14px; color: var(--ion-color-dark); }
.row span { font-size: 12px; color: var(--hf-muted-text); }
</style>
