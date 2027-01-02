<!-- DEV ONLY preview of the IslamTaiwan review screen. Reads our places; saves nothing. -->
<template>
  <ion-page>
    <ion-header class="ion-no-border">
      <ion-toolbar>
        <ion-title>IslamTaiwan review (preview)</ion-title>
      </ion-toolbar>
    </ion-header>
    <ion-content>
      <div class="wrap">
        <p class="note">Dev preview. Nothing is saved. Showing {{ items.length }} of {{ data.total }} records to decide.</p>
        <p class="count">{{ Object.keys(decisions).length }} of {{ items.length }} decided</p>

        <p class="examples">
          <ion-button size="small" color="carrot" router-link="/place/7">Existing place</ion-button>
          <ion-button v-for="id in newIds" :key="id" size="small" color="carrot" fill="outline" :router-link="`/place/it-${id}`">New place {{ id }}</ion-button>
        </p>

        <div v-for="item in items" :key="item.theirs.id" class="card">
          <div class="eyebrow">{{ item.reason }} · {{ item.metres }} m apart</div>
          <div class="side">
            <span class="who">IslamTaiwan</span>
            <strong>{{ item.theirs.name }}</strong>
            <span>{{ item.theirs.address }}</span>
            <span>{{ item.theirs.phone || 'No phone' }} · {{ item.theirs.certificates.join(', ') || 'No certificate' }}</span>
            <a :href="item.theirs.url" target="_blank" rel="noopener">Their page</a>
          </div>
          <div class="side">
            <span class="who">Halal Formosa</span>
            <strong>{{ ours[item.ourId]?.name ?? '…' }}</strong>
            <span>{{ ours[item.ourId]?.address }}</span>
            <span>{{ ours[item.ourId]?.phone || 'No phone' }}</span>
            <router-link :to="`/place/${item.ourId}`">Our page</router-link>
          </div>
          <div class="actions">
            <ion-button
              v-for="choice in choices"
              :key="choice"
              size="small"
              color="carrot"
              :fill="decisions[item.theirs.id] === choice ? 'solid' : 'outline'"
              @click="decisions[item.theirs.id] = choice"
            >{{ choice }}</ion-button>
          </div>
        </div>
      </div>
    </ion-content>
  </ion-page>
</template>

<script setup lang="ts">
import { reactive } from 'vue'
import { IonButton, IonContent, IonHeader, IonPage, IonTitle, IonToolbar } from '@ionic/vue'
import { supabase } from '@/plugins/supabaseClient'
import data from './islamtaiwanPreview.json'

const items = data.review
const newIds = Object.keys(data.newPlaces)
const choices = ['Same place', 'Different', 'Closed']
const decisions = reactive<Record<string, string>>({})
const ours = reactive<Record<number, { name: string; address: string; phone: string | null }>>({})

supabase
  .from('locations')
  .select('id, name, address, phone')
  .in('id', items.map((i) => i.ourId))
  .then(({ data: rows }) => rows?.forEach((r) => (ours[r.id] = r)))
</script>

<style scoped>
.wrap { max-width: 640px; margin: 0 auto; padding: 16px; }
.note { color: var(--ion-color-medium); font-size: 13px; margin: 0 0 4px; }
.count { font-weight: 700; margin: 0 0 12px; }
.card { background: var(--ion-card-background, #fff); border: 1px solid rgba(127, 127, 127, 0.18); border-radius: 16px; padding: 14px; margin-bottom: 12px; }
.eyebrow { text-transform: uppercase; font-size: 11px; font-weight: 700; color: #c96718; margin-bottom: 8px; }
.side { display: flex; flex-direction: column; gap: 2px; font-size: 13px; padding: 8px 0; border-top: 1px solid rgba(127, 127, 127, 0.14); }
.side strong { font-size: 15px; }
.who { font-size: 11px; color: var(--ion-color-medium); }
.actions { display: flex; flex-wrap: wrap; gap: 6px; padding-top: 6px; }
</style>
