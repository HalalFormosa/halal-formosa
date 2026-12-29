<template>
  <div class="lang-picker-container">
    <!-- Slot for the trigger. The parent can pass a custom button if needed. -->
    <slot name="trigger" :openModal="openModal" :currentLang="currentLang">
      <ion-button fill="clear" class="lang-trigger-btn" @click="openModal">
        <span class="flag-icon" v-if="currentLang?.flag">
          <img :src="currentLang.flag" :alt="currentLang.name" />
        </span>
        {{ currentLang?.name }}
      </ion-button>
    </slot>

    <!-- Language Picker Modal -->
    <ion-modal :is-open="isOpen" @didDismiss="isOpen = false" :initial-breakpoint="0.75" :breakpoints="[0, 0.75, 1]">
      <ion-header>
        <ion-toolbar>
          <ion-title>{{ $t('settings.language', 'Language') }}</ion-title>
          <ion-buttons slot="end">
            <ion-button @click="isOpen = false">{{ $t('common.close', 'Close') }}</ion-button>
          </ion-buttons>
        </ion-toolbar>
        <ion-toolbar>
          <ion-searchbar 
            v-model="searchQuery" 
            :placeholder="$t('common.search', 'Search')"
            animated
          ></ion-searchbar>
        </ion-toolbar>
      </ion-header>
      <ion-content>
        <ion-list>
          <ion-item 
            v-for="l in filteredLanguages" 
            :key="l.code" 
            button 
            @click="selectLanguage(l.code)"
          >
            <div slot="start" class="flag-container">
              <img :src="l.flag" :alt="l.name" class="flag-img" />
            </div>
            <ion-label style="font-weight: 500;">{{ l.name }}</ion-label>
            <ion-icon 
              v-if="l.code === currentLocale" 
              :icon="checkmarkOutline" 
              slot="end" 
              color="primary"
            ></ion-icon>
          </ion-item>
        </ion-list>
      </ion-content>
    </ion-modal>
  </div>
</template>

<script setup lang="ts">
import { ref, computed } from 'vue';
import { 
  IonButton, 
  IonModal, 
  IonHeader, 
  IonToolbar, 
  IonTitle, 
  IonButtons, 
  IonSearchbar, 
  IonContent, 
  IonList, 
  IonItem, 
  IonLabel, 
  IonIcon 
} from '@ionic/vue';
import { checkmarkOutline } from 'ionicons/icons';
import { useI18n } from 'vue-i18n';
import { setAppLocale } from '@/i18n';

const { t, locale } = useI18n();

const isOpen = ref(false);
const searchQuery = ref('');

const emit = defineEmits(['update']);

const props = defineProps({
  modelValue: {
    type: String,
    default: null
  }
});

// Use modelValue if provided, otherwise fallback to vue-i18n locale
const currentLocale = computed(() => props.modelValue || locale.value);

const languages = [
  { code: 'en', get name() { return t('languageNames.en') }, english: 'English', flag: 'https://flagcdn.com/w80/us.png' },
  { code: 'zh', get name() { return t('languageNames.zh') }, english: 'Chinese (Traditional)', flag: 'https://flagcdn.com/w80/tw.png' },
  { code: 'zh-CN', get name() { return t('languageNames.zh-CN') }, english: 'Chinese (Simplified)', flag: 'https://flagcdn.com/w80/cn.png' },
  { code: 'ja', get name() { return t('languageNames.ja') }, english: 'Japanese', flag: 'https://flagcdn.com/w80/jp.png' },
  { code: 'ko', get name() { return t('languageNames.ko') }, english: 'Korean', flag: 'https://flagcdn.com/w80/kr.png' },
  { code: 'th', get name() { return t('languageNames.th') }, english: 'Thai', flag: 'https://flagcdn.com/w80/th.png' },
  { code: 'vi', get name() { return t('languageNames.vi') }, english: 'Vietnamese', flag: 'https://flagcdn.com/w80/vn.png' },
  { code: 'tl', get name() { return t('languageNames.tl') }, english: 'Filipino', flag: 'https://flagcdn.com/w80/ph.png' },
  { code: 'id', get name() { return t('languageNames.id') }, english: 'Indonesian', flag: 'https://flagcdn.com/w80/id.png' },
  { code: 'ms', get name() { return t('languageNames.ms') }, english: 'Malay', flag: 'https://flagcdn.com/w80/my.png' },
  { code: 'ms-bn', get name() { return t('languageNames.ms-bn') }, english: 'Malay (Brunei)', flag: 'https://flagcdn.com/w80/bn.png' },
  { code: 'hi', get name() { return t('languageNames.hi') }, english: 'Hindi', flag: 'https://flagcdn.com/w80/in.png' },
  { code: 'ur', get name() { return t('languageNames.ur') }, english: 'Urdu', flag: 'https://flagcdn.com/w80/pk.png' },
  { code: 'bn', get name() { return t('languageNames.bn') }, english: 'Bengali', flag: 'https://flagcdn.com/w80/bd.png' },
  { code: 'ar', get name() { return t('languageNames.ar') }, english: 'Arabic', flag: 'https://flagcdn.com/w80/sa.png' },
  { code: 'tr', get name() { return t('languageNames.tr') }, english: 'Turkish', flag: 'https://flagcdn.com/w80/tr.png' }
];

const currentLang = computed(() => {
  return languages.find(l => l.code === currentLocale.value) || languages[0];
});

const filteredLanguages = computed(() => {
  const sorted = [...languages].sort((a, b) => a.name.localeCompare(b.name));
  if (!searchQuery.value) return sorted;
  const q = searchQuery.value.toLowerCase();
  return sorted.filter(l => 
    l.name.toLowerCase().includes(q) || 
    l.english.toLowerCase().includes(q) || 
    l.code.toLowerCase().includes(q)
  );
});

const openModal = () => {
  isOpen.value = true;
};

const selectLanguage = (code: string) => {
  if (code) {
    // Loads the language's messages, then switches, saves it and sets the text direction.
    void setAppLocale(code);
    emit('update', code);
  }
  isOpen.value = false;
  searchQuery.value = ''; // Reset search on close
};
</script>

<style scoped>
.lang-trigger-btn {
  --color: inherit;
  font-weight: 500;
}

.flag-icon {
  display: inline-block;
  width: 20px;
  height: 14px;
  margin-right: 8px;
  border-radius: 2px;
  overflow: hidden;
  border: 1px solid rgba(0,0,0,0.1);
  vertical-align: middle;
}

.flag-icon img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  display: block;
}

.flag-container {
  width: 32px; 
  height: 22px; 
  border-radius: 4px; 
  overflow: hidden; 
  border: 1px solid rgba(0,0,0,0.1); 
  margin-right: 12px;
}

.flag-img {
  width: 100%; 
  height: 100%; 
  object-fit: cover;
}
</style>
