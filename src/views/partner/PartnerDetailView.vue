<template>
  <ion-page>
    <ion-header>
      <app-header
          :title="body.name || $t('partner.detailTitle')"
          :showBack="true"
          icon="none"
      />

    </ion-header>

    <ion-content>

      <div class="hero-cover">
        <template v-if="loading">
          <div class="hero-content">
            <ion-skeleton-text
                animated
                style="width:72px;height:72px;border-radius:12px;margin-bottom:8px;"
            />
            <ion-skeleton-text
                animated
                style="width:180px;height:20px;"
            />
          </div>
        </template>

        <template v-else>
          <div
              class="hero-bg"
              :style="{ backgroundImage: `url(${body.logo})` }"
          ></div>

          <div
              class="hero-content"
              :class="body.partner_tier === 'gold' && 'hf-gold-glow'"
          >
            <div
                :class="['hero-logo-wrap', { 'gold-glow-wrap': body.partner_tier === 'gold' }]"
                @click="openLogoPreview"
            >
              <img
                  :src="body.logo"
                  :alt="body.name"
                  class="hero-logo clickable"
                  @error="(e) => (e.target as any).src = '/placeholders/image.svg'"
              />
            </div>

            <h2 class="body-name">{{ body.name }}</h2>

            <!-- Partner tier badge -->
            <ion-badge
                v-if="body.partner_tier"
                :class="[
    'tier-badge',
    'partner-detail-badge',
    `${body.partner_tier}`,
    'ion-text-uppercase'
  ]"
            >
              {{ body.partner_tier }} {{ $t('ui.partner.partner') }}
            </ion-badge>

            <!-- Verified only (no tier) -->
            <ion-badge
                v-else-if="body.verified"
                color="success"
                class="partner-verified-badge"
            >
              {{ verifiedBadgeLabel(body.partner_type) }}
            </ion-badge>


          </div>
        </template>
      </div>


      <div class="ion-padding">

        <!-- Visit or get in touch without scrolling past the story. The first one
             available is the primary action. -->
        <div v-if="!loading && (body.address || body.phone || body.website)" class="quick-actions">
          <a
              v-if="body.address"
              class="quick-action"
              :href="mapsUrl"
              target="_blank"
              rel="noopener"
          >
            <ion-icon :icon="navigateOutline" aria-hidden="true" />
            <span>{{ $t('business.analytics.directions') }}</span>
          </a>
          <a v-if="body.phone" class="quick-action" :href="`tel:${body.phone}`">
            <ion-icon :icon="callOutline" aria-hidden="true" />
            <span>{{ $t('common.call') }}</span>
          </a>
          <button v-if="body.website" type="button" class="quick-action" @click="openWebsite">
            <ion-icon :icon="globeOutline" aria-hidden="true" />
            <span>{{ $t('profile.social.website') }}</span>
          </button>
        </div>

        <!-- Scopes / Categories -->
        <div class="scope-inline">
          <ion-chip
              v-for="scope in body.scopes"
              :key="scope"
              class="scope-chip chip-primary"
          >
            {{ scope }}
          </ion-chip>
        </div>

        <!-- About -->
        <ion-card>
          <ion-card-header>
            <ion-card-title>{{ $t('partner.about') }}</ion-card-title>
          </ion-card-header>

          <ion-card-content>
            <template v-if="loading">
              <ion-skeleton-text animated style="width:100%;height:14px;margin-bottom:8px;" />
              <ion-skeleton-text animated style="width:95%;height:14px;margin-bottom:8px;" />
              <ion-skeleton-text animated style="width:80%;height:14px;" />
            </template>

            <template v-else>
              <p :class="['body-description', { clamped: aboutIsLong && !aboutOpen }]" v-text="body.about"></p>
              <button v-if="aboutIsLong" type="button" class="about-toggle" :aria-expanded="aboutOpen" @click="aboutOpen = !aboutOpen">
                {{ $t(aboutOpen ? 'home.missing.less' : 'home.missing.more') }}
              </button>
            </template>
          </ion-card-content>
        </ion-card>


        <ion-card v-if="body.slug === ISLAMTAIWAN.partnerSlug" button router-link="/learn">
          <ion-card-content style="display: flex; align-items: center; gap: 12px;">
            <img :src="body.logo || ''" alt="" style="width: 40px; height: 40px; border-radius: 10px; background: #fff; flex-shrink: 0;" />
            <div style="flex: 1; text-align: left;">
              <div style="font-size: 15px; font-weight: 800; color: var(--ion-color-dark);">{{ $t('learn.title') }}</div>
              <div style="font-size: 12px; color: var(--hf-muted-text);">{{ $t('learn.subtitle') }}</div>
            </div>
            <span aria-hidden="true" style="font-size: 22px; color: var(--ion-color-carrot);">›</span>
          </ion-card-content>
        </ion-card>

        <partner-communities v-if="!loading && body.id" :partner-id="body.id" />

        <!-- Programs -->
        <ion-card v-if="loading || body.programs.length">
          <ion-card-header>
            <ion-card-title>
              {{ $t('partner.programs') }}
            </ion-card-title>
          </ion-card-header>

          <ion-card-content>
            <template v-if="loading">
              <ion-skeleton-text animated style="width:90%;height:14px;margin-bottom:6px;" />
              <ion-skeleton-text animated style="width:75%;height:14px;margin-bottom:6px;" />
              <ion-skeleton-text animated style="width:60%;height:14px;" />
            </template>

            <ul v-else class="program-list">
              <li v-for="p in body.programs" :key="p">
                {{ p }}
              </li>
            </ul>
          </ion-card-content>
        </ion-card>

        <!-- Certified Products (Gold Partner only) -->
        <ion-card
            v-if="body.partner_tier === 'gold' && (loadingProducts || certifiedProducts.length)"
        >
          <ion-card-header>
            <ion-card-title>
              {{ $t('ui.partner.certifiedProducts') }}
            </ion-card-title>
          </ion-card-header>

          <ion-card-content>
            <!-- Skeleton -->
            <template v-if="loadingProducts">
              <ion-skeleton-text animated style="width:100%;height:140px;border-radius:12px;" />
              <ion-skeleton-text animated style="width:80%;height:14px;margin-top:8px;" />
            </template>

            <!-- Products (Horizontal Scroll) -->
            <div v-else class="discover-scroll">
              <div class="discover-track">
                <ion-card
                    v-for="p in certifiedProducts"
                    :key="p.id"
                    class="discover-item discover-item--scroll"
                    button
                    @click="openCertifiedProduct(p)"
                >
                  <img
                      :src="p.photo_front_url || '/placeholders/product.svg'"
                      class="discover-img"
                      @error="(e) => (e.target as any).src = '/placeholders/product.svg'"
                  />
                  <ion-label class="discover-label">
                    <p class="discover-name" style="text-align: center;">{{ p.name }}</p>
                    <ion-chip color="success" style="font-size:10px; height: 20px; margin-top: 4px;">
                      {{ p.status }}
                    </ion-chip>
                  </ion-label>
                </ion-card>
              </div>
            </div>
          </ion-card-content>
        </ion-card>

        <!-- Certified Locations (Gold Partner only) -->
        <ion-card
            v-if="body.partner_tier === 'gold' && (loadingLocations || certifiedLocations.length)"
        >
          <ion-card-header>
            <ion-card-title>
              {{ body.partner_type === 'halal_body' ? $t('ui.partner.certifiedLocations') : $t('ui.partner.affiliatedStores') }}
            </ion-card-title>
          </ion-card-header>

          <ion-card-content>
            <!-- Skeleton -->
            <template v-if="loadingLocations">
              <ion-skeleton-text animated style="width:100%;height:140px;border-radius:12px;" />
              <ion-skeleton-text animated style="width:80%;height:14px;margin-top:8px;" />
            </template>

            <!-- Locations (Horizontal Scroll) -->
            <div v-else class="discover-scroll">
              <div class="discover-track">
                <ion-card
                    v-for="loc in certifiedLocations"
                    :key="loc.id"
                    class="discover-item discover-item--scroll"
                    button
                    @click="openCertifiedLocation(loc)"
                >
                  <img
                      :src="loc.image || '/placeholders/place.svg'"
                      class="discover-img"
                      @error="(e) => (e.target as any).src = '/placeholders/place.svg'"
                  />
                  <ion-label class="discover-label">
                    <p class="discover-name" style="text-align: center;">{{ loc.name }}</p>
                    <p style="font-size:12px;color:var(--ion-color-medium)">
                      {{ loc.location_types?.name }}
                    </p>
                  </ion-label>
                </ion-card>
              </div>
            </div>
          </ion-card-content>
        </ion-card>

        <!-- Own branches / stores (locations linked to this partner) -->
        <ion-card
            v-if="isBrandPartner && (loadingBranches || ownStoreLocations.length)"
        >
          <ion-card-header>
            <ion-card-title>{{ $t('partner.ourStores') }}</ion-card-title>
          </ion-card-header>

          <ion-card-content>
            <template v-if="loadingBranches">
              <ion-skeleton-text animated style="width:100%;height:140px;border-radius:12px;" />
            </template>

            <div v-else class="discover-scroll">
              <div class="discover-track">
                <ion-card
                    v-for="loc in ownStoreLocations"
                    :key="loc.id"
                    class="discover-item discover-item--scroll"
                    button
                    @click="openCertifiedLocation(loc)"
                >
                  <img
                      :src="loc.image || '/placeholders/place.svg'"
                      class="discover-img"
                      @error="(e) => (e.target as any).src = '/placeholders/place.svg'"
                  />
                  <ion-label class="discover-label">
                    <p class="discover-name" style="text-align: center;">{{ loc.name }}</p>
                    <p style="font-size:12px;color:var(--ion-color-medium)">
                      {{ loc.location_types?.name }}
                    </p>
                  </ion-label>
                </ion-card>
              </div>
            </div>
          </ion-card-content>
        </ion-card>

        <!-- Stores that carry this partner's products -->
        <ion-card
            v-if="isBrandPartner && (loadingStockists || stockists.length)"
        >
          <ion-card-header>
            <ion-card-title>{{ $t('partner.availableAt') }}</ion-card-title>
          </ion-card-header>

          <ion-card-content>
            <template v-if="loadingStockists">
              <ion-skeleton-text animated style="width:100%;height:80px;border-radius:12px;" />
            </template>

            <div v-else class="stockist-row">
              <div
                  v-for="s in stockists"
                  :key="s.id"
                  class="stockist-item"
                  :role="s.website ? 'button' : undefined"
                  @click="openStockist(s)"
              >
                <img v-if="s.logo_url" :src="s.logo_url" :alt="s.name" class="stockist-logo" />
                <span class="stockist-name">{{ s.name }}</span>
              </div>
            </div>
          </ion-card-content>
        </ion-card>

        <!-- Produced Products (Campus) / Provided Products (brand & merchant partners) -->
        <ion-card
            v-if="hasProducedProducts && (loadingProducedProducts || producedProducts.length)"
        >
          <ion-card-header>
            <ion-card-title>
              {{ body.partner_type === 'campus' ? $t('partner.producedProducts') : $t('partner.productsBy', { name: body.name }) }}
            </ion-card-title>
          </ion-card-header>

          <ion-card-content>
            <!-- Skeleton -->
            <template v-if="loadingProducedProducts">
              <ion-skeleton-text animated style="width:100%;height:140px;border-radius:12px;" />
              <ion-skeleton-text animated style="width:80%;height:14px;margin-top:8px;" />
            </template>

            <!-- Products (Horizontal Scroll) -->
            <div v-else class="discover-scroll">
              <div class="discover-track">
                <ion-card
                    v-for="p in producedProducts"
                    :key="p.id"
                    class="discover-item discover-item--scroll"
                    button
                    @click="openProducedProduct(p)"
                >
                  <img
                      :src="p.photo_front_url || '/placeholders/product.svg'"
                      class="discover-img"
                      @error="(e) => (e.target as any).src = '/placeholders/product.svg'"
                  />
                  <ion-label class="discover-label">
                    <p class="discover-name" style="text-align: center;">{{ p.name }}</p>
                    <ion-chip
                        v-if="p.status"
                        :color="p.status === 'Halal' ? 'success' : 'primary'"
                        style="font-size:10px; height: 20px; margin-top: 4px;"
                    >
                      {{ p.status }}
                    </ion-chip>
                  </ion-label>
                </ion-card>
              </div>
            </div>
          </ion-card-content>
        </ion-card>

        <!-- Nearby Locations (Tag-based matching to Partner Slug) -->
        <ion-card
            v-if="(body.partner_type === 'campus') && (loadingNearby || nearbyLocations.length)"
        >
          <ion-card-header>
            <div class="card-header-row">
              <ion-card-title>{{ $t('ui.partner.nearbyLocations') }}</ion-card-title>
              <ion-button
                  fill="clear"
                  size="small"
                  color="carrot"
                  @click="viewAllNearbyLocations"
              >
                {{ $t('home.viewMore') }}
              </ion-button>
            </div>
          </ion-card-header>

          <ion-card-content>
            <!-- Skeleton -->
            <template v-if="loadingNearby">
              <ion-skeleton-text animated style="width:100%;height:140px;border-radius:12px;" />
              <ion-skeleton-text animated style="width:80%;height:14px;margin-top:8px;" />
            </template>

            <!-- Locations -->
            <!-- Locations (Horizontal Scroll) -->
            <div v-else class="discover-scroll">
              <div class="discover-track">
                <ion-card
                    v-for="loc in nearbyLocations"
                    :key="loc.id"
                    :class="[
                      'discover-item', 
                      'discover-item--scroll',
                      loc.partner?.partner_tier ? 'tier-card-' + loc.partner.partner_tier.toLowerCase() : ''
                    ]"
                    button
                    @click="openNearbyLocation(loc)"
                >
                  <!-- Tier Badge -->
                  <ion-badge
                      v-if="loc.partner?.partner_tier"
                      :class="['tier-badge', loc.partner.partner_tier.toLowerCase()]"
                  >
                    <ion-icon :icon="sparkles" />
                    <span>{{ $t('home.partnerTier', { tier: (loc.partner.partner_tier || '').toUpperCase() }) }}</span>
                  </ion-badge>

                  <!-- Premium Flare -->
                  <div v-if="['gold', 'silver'].includes(String(loc.partner?.partner_tier || '').toLowerCase())" class="premium-flare"></div>

                  <img
                      :src="loc.image || '/placeholders/place.svg'"
                      :alt="$t('home.altLocation')"
                      class="discover-img"
                      @error="(e) => (e.target as any).src = '/placeholders/place.svg'"
                  />
                  <ion-label class="discover-label">
                    <div class="name-row">
                      <h3 class="discover-name">{{ loc.name }}</h3>
                      <div v-if="loc.partner?.partner_tier" class="home-partner-verified">
                        <ion-icon :icon="shieldCheckmarkOutline" />
                      </div>
                    </div>
                    <!-- Distance label -->
                    <p v-if="loc.distance" class="distance-label">
                      <ion-icon :icon="locationOutline" />
                      {{ $t('ui.partner.kmFrom', { distance: loc.distance, place: body.slug === 'ntu' ? 'NTU' : body.name }) }}
                    </p>
                    <p class="added-label">{{ $t('home.added') }} {{ fromNowToTaipei(loc.created_at) }}</p>
                  </ion-label>
                </ion-card>
              </div>
            </div>
          </ion-card-content>
        </ion-card>

        <!-- Product from Indonesia (IETO/KDEI only) -->
        <ion-card
            v-if="body.slug === 'kdei-taipei' && (loadingIndonesianProducts || indonesianProducts.length)"
        >
          <ion-card-header>
            <div class="card-header-row">
              <ion-card-title>{{ $t('ui.partner.productFromIndonesia') }}</ion-card-title>
              <ion-button
                  fill="clear"
                  size="small"
                  color="carrot"
                  @click="viewAllIndonesianProducts"
              >
                {{ $t('home.viewMore') }}
              </ion-button>
            </div>
          </ion-card-header>

          <ion-card-content>
            <template v-if="loadingIndonesianProducts">
              <ion-skeleton-text animated style="width:100%;height:140px;border-radius:12px;" />
              <ion-skeleton-text animated style="width:80%;height:14px;margin-top:8px;" />
            </template>

            <div v-else class="discover-scroll">
              <div class="discover-track">
                <ion-card
                    v-for="p in indonesianProducts"
                    :key="p.id"
                    class="discover-item discover-item--scroll"
                    button
                    @click="openProducedProduct(p)"
                >
                  <img
                      :src="p.photo_front_url || '/placeholders/product.svg'"
                      class="discover-img"
                      @error="(e) => (e.target as any).src = '/placeholders/product.svg'"
                  />
                  <ion-label class="discover-label">
                    <p class="discover-name" style="text-align: center;">{{ p.name }}</p>
                    <ion-chip
                        v-if="p.status"
                        :color="p.status === 'Halal' ? 'success' : 'primary'"
                        style="font-size:10px; height: 20px; margin-top: 4px;"
                    >
                      {{ p.status }}
                    </ion-chip>
                  </ion-label>
                </ion-card>
              </div>
            </div>
          </ion-card-content>
        </ion-card>

        <!-- Halal Indonesian Restaurant List (IETO/KDEI only) -->
        <ion-card
            v-if="body.slug === 'kdei-taipei' && (loadingHalalIndoRestaurants || halalIndoRestaurants.length)"
        >
          <ion-card-header>
            <div class="card-header-row">
              <ion-card-title>{{ $t('ui.partner.halalIndonesianRestaurantList') }}</ion-card-title>
              <ion-button
                  fill="clear"
                  size="small"
                  color="carrot"
                  @click="viewAllHalalIndoRestaurants"
              >
                {{ $t('home.viewMore') }}
              </ion-button>
            </div>
          </ion-card-header>

          <ion-card-content>
            <template v-if="loadingHalalIndoRestaurants">
              <ion-skeleton-text animated style="width:100%;height:140px;border-radius:12px;" />
              <ion-skeleton-text animated style="width:80%;height:14px;margin-top:8px;" />
            </template>

            <div v-else class="discover-scroll">
              <div class="discover-track">
                <ion-card
                    v-for="loc in halalIndoRestaurants"
                    :key="loc.id"
                    class="discover-item discover-item--scroll"
                    button
                    @click="openCertifiedLocation(loc)"
                >
                  <img
                      :src="loc.image || '/placeholders/place.svg'"
                      class="discover-img"
                      @error="(e) => (e.target as any).src = '/placeholders/place.svg'"
                  />
                  <ion-label class="discover-label">
                    <p class="discover-name" style="text-align: center;">{{ loc.name }}</p>
                    <p style="font-size:12px;color:var(--ion-color-medium)">
                      {{ loc.location_types?.name }}
                    </p>
                  </ion-label>
                </ion-card>
              </div>
            </div>
          </ion-card-content>
        </ion-card>

        <!-- Muslim-friendly Indonesian Restaurant List (IETO/KDEI only) -->
        <ion-card
            v-if="body.slug === 'kdei-taipei' && (loadingMuslimFriendlyIndoRestaurants || muslimFriendlyIndoRestaurants.length)"
        >
          <ion-card-header>
            <div class="card-header-row">
              <ion-card-title>{{ $t('ui.partner.muslimFriendlyIndonesianRestaurantList') }}</ion-card-title>
              <ion-button
                  fill="clear"
                  size="small"
                  color="carrot"
                  @click="viewAllMuslimFriendlyIndoRestaurants"
              >
                {{ $t('home.viewMore') }}
              </ion-button>
            </div>
          </ion-card-header>

          <ion-card-content>
            <template v-if="loadingMuslimFriendlyIndoRestaurants">
              <ion-skeleton-text animated style="width:100%;height:140px;border-radius:12px;" />
              <ion-skeleton-text animated style="width:80%;height:14px;margin-top:8px;" />
            </template>

            <div v-else class="discover-scroll">
              <div class="discover-track">
                <ion-card
                    v-for="loc in muslimFriendlyIndoRestaurants"
                    :key="loc.id"
                    class="discover-item discover-item--scroll"
                    button
                    @click="openCertifiedLocation(loc)"
                >
                  <img
                      :src="loc.image || '/placeholders/place.svg'"
                      class="discover-img"
                      @error="(e) => (e.target as any).src = '/placeholders/place.svg'"
                  />
                  <ion-label class="discover-label">
                    <p class="discover-name" style="text-align: center;">{{ loc.name }}</p>
                    <p style="font-size:12px;color:var(--ion-color-medium)">
                      {{ loc.location_types?.name }}
                    </p>
                  </ion-label>
                </ion-card>
              </div>
            </div>
          </ion-card-content>
        </ion-card>

        <!-- Trips (Gold Partner only) -->
        <ion-card
            v-if="body.partner_tier === 'gold' && (loadingTrips || partnerTrips.length)"
        >
          <ion-card-header>
            <ion-card-title>
              {{ $t('ui.partner.partnerTrips') }}
            </ion-card-title>
          </ion-card-header>

          <ion-card-content>

            <!-- Skeleton -->
            <template v-if="loadingTrips">
              <ion-skeleton-text animated style="width:100%;height:140px;border-radius:12px;" />
              <ion-skeleton-text animated style="width:80%;height:14px;margin-top:8px;" />
            </template>

            <!-- Trips (Horizontal Scroll) -->
            <div v-else class="discover-scroll">
              <div class="discover-track">
                <ion-card
                    v-for="trip in partnerTrips"
                    :key="trip.id"
                    class="discover-item discover-item--scroll"
                    button
                    @click="openTrip(trip)"
                >
                  <img
                      :src="trip.cover_url || '/placeholders/image.svg'"
                      class="discover-img"
                      @error="(e) => (e.target as any).src = '/placeholders/image.svg'"
                  />

                  <ion-label class="discover-label">
                    <p class="discover-name" style="text-align: center;">
                      {{ $i18n.locale === 'zh-tw'
                        ? (trip.title_zh || trip.title)
                        : trip.title }}
                    </p>

                    <p style="font-size:12px;color:var(--ion-color-medium); margin-top: 4px;">
                      {{ trip.duration }}
                    </p>
                  </ion-label>
                </ion-card>
              </div>
            </div>

          </ion-card-content>
        </ion-card>



        <!-- Contact -->
        <ion-card>
          <ion-card-header>
            <ion-card-title>
              {{ $t('partner.contact') }}
            </ion-card-title>
            <ion-button
                v-if="isPartnerOwner"
                size="small"
                fill="outline"
                color="carrot"
                class="pd-edit-btn"
                @click="router.push(`/partner/${id}/edit`)"
            >
              {{ $t('partner.edit.editPage') }}
            </ion-button>
          </ion-card-header>

          <ion-card-content>
            <template v-if="loading">
              <ion-skeleton-text animated style="width:80%;height:14px;margin-bottom:8px;" />
              <ion-skeleton-text animated style="width:60%;height:14px;margin-bottom:8px;" />
              <ion-skeleton-text animated style="width:70%;height:14px;" />
            </template>

            <template v-else>
              <p v-if="body.address">{{ body.address }}</p>
              <p v-if="body.phone">{{ body.phone }}</p>
              <p v-if="body.email">{{ body.email }}</p>

              <a
                  v-if="body.website"
                  href="#"
                  @click.prevent="openWebsite"
                  class="external-link"
              >
              {{ body.website }}
              </a>
            </template>
          </ion-card-content>
        </ion-card>


      </div>

    </ion-content>

    <ion-modal :is-open="showLogoModal" @didDismiss="closeLogoPreview">
      <ion-content fullscreen>

        <!-- Close button -->
        <ion-button
            fill="solid"
            color="carrot"
            class="image-modal-close-btn"
            @click="closeLogoPreview"
        >
          ✕
        </ion-button>

        <!-- Fullscreen Swiper -->
        <Swiper
            :modules="[Zoom]"
            :zoom="true"
            :slides-per-view="1"
            class="fullscreen-swiper"
        >
          <SwiperSlide>
            <div class="swiper-zoom-container">
              <img
                  :src="body.logo"
                  :alt="body.name"
                  @error="(e) => (e.target as any).src = '/placeholders/image.svg'"
              />
            </div>
          </SwiperSlide>
        </Swiper>

      </ion-content>
    </ion-modal>

  </ion-page>
</template>

<script setup lang="ts">
import { pushOrBack } from '@/utils/pushOrBack'
import { ref, computed, onMounted } from 'vue'
import { useRoute } from 'vue-router'
import { ISLAMTAIWAN } from '@/learn/partner'
import {
  IonPage,
  IonContent,
  IonCard,
  IonCardHeader,
  IonCardTitle,
  IonCardContent,
  IonChip,
  IonBadge,
  IonModal,
  IonHeader,
    IonSkeletonText,
    IonLabel,
    IonButton,
    IonIcon,
    useIonRouter
} from '@ionic/vue'
import AppHeader from '@/components/AppHeader.vue'
import PartnerCommunities from '@/components/events/PartnerCommunities.vue'
import { supabase } from '@/plugins/supabaseClient'
import { Swiper, SwiperSlide } from 'swiper/vue'
import { Zoom } from 'swiper/modules'
import 'swiper/css'
import 'swiper/css/zoom'
import {Browser} from "@capacitor/browser";
import {ActivityLogService} from "@/services/ActivityLogService";
import { PartnerService } from '@/services/PartnerService'
import router from "@/router";
import { sparkles, shieldCheckmarkOutline, locationOutline, navigateOutline, callOutline, globeOutline } from 'ionicons/icons'
import dayjs from 'dayjs'
import relativeTime from 'dayjs/plugin/relativeTime'
import utc from 'dayjs/plugin/utc'
import timezone from 'dayjs/plugin/timezone'
import { useI18n } from 'vue-i18n'

const { t } = useI18n()

dayjs.extend(relativeTime)
dayjs.extend(utc)
dayjs.extend(timezone)

const fromNowToTaipei = (date: string | undefined) => {
  if (!date) return ''
  return dayjs(date).tz('Asia/Taipei').fromNow()
}

/**
 * Haversine formula to calculate straight-line distance in km
 */
function haversineDistance(lat1: number, lon1: number, lat2: number, lon2: number) {
  const R = 6371; // Radius of Earth in km
  const dLat = (lat2 - lat1) * Math.PI / 180;
  const dLon = (lon2 - lon1) * Math.PI / 180;
  const a = 
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) * 
    Math.sin(dLon / 2) * Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return (R * c).toFixed(1);
}

const PARTNER_COORDS: Record<string, { lat: number; lng: number }> = {
  'ntu': { lat: 25.01737, lng: 121.5398 } // NTU Main Campus center
}


const route = useRoute()
const ionRouter = useIonRouter()
const id = route.params.id as string

const loading = ref(true)
const showLogoModal = ref(false)

function openLogoPreview() {
  ActivityLogService.log('partner_logo_preview', {
    partner_id: body.value.id,
    partner_name: body.value.name,
    partner_tier: body.value.partner_tier
  })

  showLogoModal.value = true
}


function closeLogoPreview() {
  showLogoModal.value = false
}
/* ---------------- State ---------------- */
type Partner = {
  id: string
  name: string
  slug: string
  logo: string
  verified: boolean
  partner_tier?: 'gold' | 'silver' | 'bronze' | null
  partner_type?: 'campus' | 'halal_body' | 'vendor' | 'merchant' | 'organization' | 'government' | null
  scopes: string[]
  about: string
  programs: string[]
  address: string
  phone: string
  email: string
  website: string
}


// Shown only to this partner page's owner (and admins); the server enforces edits.
const isPartnerOwner = ref(false)

const body = ref<Partner>({
  id: '',
  name: '',
  slug: '',
  logo: '',
  verified: false,
  partner_tier: null,
  partner_type: null,
  scopes: [],
  about: '',
  programs: [],
  address: '',
  phone: '',
  email: '',
  website: ''
})



const verifiedBadgeLabel = (type?: Partner['partner_type']) => {
  switch (type) {
    case 'halal_body': return t('ui.partner.verifiedHalalCertificationBody')
    case 'campus': return t('ui.partner.verifiedCampusPartner')
    case 'vendor': return t('ui.partner.verifiedVendor')
    case 'merchant': return t('ui.partner.verifiedMerchant')
    case 'government': return t('ui.partner.verifiedGovernmentPartner')
    default: return t('ui.partner.verifiedPartner')
  }
}

/* ---------------- Fetch ---------------- */

async function fetchPartner(id: string) {
  const { data, error } = await supabase
      .from('partners')
      .select(`
    id,
    name,
    slug,
    logo_url,
    verified,
    partner_tier,
    partner_type,
    about,
    address,
    phone,
    email,
    website,

    partners_scopes (
      partner_scopes (
        id,
        name,
        icon,
        color
      )
    ),

    partner_programs (
      id,
      name
    )
  `)
      .eq('id', id)
      .single()



  if (error) {
    console.error('[Partner]', error)
    return
  }

  body.value = {
    id: data.id,
    name: data.name,
    slug: data.slug,
    logo: data.logo_url,
    verified: data.verified,
    partner_tier: data.partner_tier,
    partner_type: data.partner_type,
    about: data.about ?? '',
    address: data.address ?? '',
    phone: data.phone ?? '',
    email: data.email ?? '',
    website: data.website ?? '',
    scopes: data.partners_scopes?.map(
        (bs: any) => bs.partner_scopes.name
    ) ?? [],
    programs: data.partner_programs?.map(
        (p: any) => p.name
    ) ?? []
  }
}

const certifiedProducts = ref<any[]>([])
const loadingProducts = ref(false)

async function fetchCertifiedProducts() {
  if (body.value.partner_tier !== 'gold') return

  loadingProducts.value = true

  const { data, error } = await supabase
      .from('product_certifications')
      .select(`
      id,
      certified_at,
      products (
        id,
        barcode,
        name,
        status,
        photo_front_url
      )
    `)
      .eq('partner_id', body.value.id)
      .eq('status', 'active')

  if (!error && data) {
    certifiedProducts.value = data
        .filter(d => d.products)
        .map(d => ({
          ...d.products,
          certified_at: d.certified_at
        }))
  }

  loadingProducts.value = false
}

const producedProducts = ref<any[]>([])
const loadingProducedProducts = ref(false)

const PRODUCT_PROVIDER_TYPES = ['campus', 'merchant', 'vendor', 'organization']
const hasProducedProducts = computed(() => PRODUCT_PROVIDER_TYPES.includes(body.value.partner_type || ''))
const isBrandPartner = computed(() => hasProducedProducts.value && body.value.partner_type !== 'campus')

// Branches / own stores: map places linked to this partner via locations.partner_id
const branchLocations = ref<any[]>([])
const loadingBranches = ref(false)

async function fetchBranchLocations() {
  loadingBranches.value = true

  const { data, error } = await supabase
      .from('locations')
      .select('id, name, image, address, location_types ( name )')
      .eq('partner_id', body.value.id)
      .eq('approved', true)
      .eq('is_archived', false)
      .order('name', { ascending: true })

  if (!error && data) {
    branchLocations.value = data
  }

  loadingBranches.value = false
}

// Gold partners may already list the same place under "Affiliated Stores"
const ownStoreLocations = computed(() => {
  const listed = new Set(certifiedLocations.value.map(l => l.id))
  return branchLocations.value.filter(l => !listed.has(l.id))
})

// Stores that carry this partner's products (derived from product_stores)
const stockists = ref<any[]>([])
const loadingStockists = ref(false)

async function fetchStockists() {
  loadingStockists.value = true

  const { data, error } = await supabase
      .from('product_stores')
      .select('stores ( id, name, logo_url, website, sort_order ), products!inner ( partner_id )')
      .eq('products.partner_id', body.value.id)

  if (!error && data) {
    const byId = new Map<string, any>()
    for (const row of data as any[]) {
      const s = Array.isArray(row.stores) ? row.stores[0] : row.stores
      if (s && !byId.has(s.id)) byId.set(s.id, s)
    }
    stockists.value = [...byId.values()].sort(
        (a, b) => (a.sort_order ?? 999) - (b.sort_order ?? 999) || a.name.localeCompare(b.name)
    )
  }

  loadingStockists.value = false
}

async function openStockist(s: any) {
  if (!s.website) return

  ActivityLogService.log('partner_stockist_click', {
    partner_id: body.value.id,
    partner_name: body.value.name,
    store_id: s.id,
    store_name: s.name
  })

  await Browser.open({
    url: s.website,
    windowName: '_self',
    toolbarColor: '#e67e22',
    presentationStyle: 'fullscreen',
  })
}

async function fetchProducedProducts() {
  loadingProducedProducts.value = true

  const { data, error } = await supabase
      .from('products')
      .select(`
        id,
        barcode,
        name,
        status,
        photo_front_url
      `)
      .eq('partner_id', body.value.id)
      .order('name', { ascending: true })
      .limit(50)

  if (!error && data) {
    producedProducts.value = data
  }

  loadingProducedProducts.value = false
}

const certifiedLocations = ref<any[]>([])
const loadingLocations = ref(false)

async function fetchCertifiedLocations() {
  if (body.value.partner_tier !== 'gold') return

  loadingLocations.value = true

  const { data, error } = await supabase
      .from('location_certifications')
      .select(`
      certified_at,
      locations (
        id,
        name,
        image,
        address,
        location_types ( name )
      )
    `)
      .eq('partner_id', body.value.id)
      .eq('status', 'active')

  if (!error && data) {
    certifiedLocations.value = data
        .filter(d => d.locations)
        .map(d => ({
          ...d.locations,
          certified_at: d.certified_at
        }))
  }

  loadingLocations.value = false
}

const nearbyLocations = ref<any[]>([])
const loadingNearby = ref(false)

async function fetchNearbyLocations() {
  if (!body.value.slug) return

  loadingNearby.value = true

  const { data, error } = await supabase
      .from('locations')
      .select(`
        id,
        name,
        image,
        address,
        location_types ( name ),
        created_at,
        partner:partners(partner_tier),
        lat,
        lng
      `)
      .contains('tags', [body.value.slug])
      .eq('approved', true)
      .eq('is_archived', false)

  if (!error && data) {
    const partnerPos = PARTNER_COORDS[body.value.slug]
    
    const mapped = data.map(loc => {
      const d = (partnerPos && loc.lat && loc.lng) 
        ? Number(haversineDistance(partnerPos.lat, partnerPos.lng, loc.lat, loc.lng))
        : null
        
      return {
        ...loc,
        distance: d !== null ? d.toFixed(1) : null,
        _dist: d
      }
    })

    // Sort by distance (asc)
    mapped.sort((a, b) => {
      if (a._dist === null) return 1
      if (b._dist === null) return -1
      return a._dist - b._dist
    })

    nearbyLocations.value = mapped
  }

  loadingNearby.value = false
}

const indonesianProducts = ref<any[]>([])
const loadingIndonesianProducts = ref(false)

async function fetchIndonesianProducts() {
  loadingIndonesianProducts.value = true

  const { data, error } = await supabase
      .from('products')
      .select(`
        id,
        barcode,
        name,
        status,
        photo_front_url
      `)
      .contains('tags', ['IndonesiadiTaiwan'])
      .eq('approved', true)
      .eq('is_archived', false)
      .limit(20)

  if (!error && data) {
    indonesianProducts.value = data
  }

  loadingIndonesianProducts.value = false
}

const halalIndoRestaurants = ref<any[]>([])
const loadingHalalIndoRestaurants = ref(false)

async function fetchHalalIndoRestaurants() {
  loadingHalalIndoRestaurants.value = true

  const { data, error } = await supabase
      .from('locations')
      .select(`
        id,
        name,
        image,
        address,
        location_types ( name )
      `)
      .eq('type_id', 16)
      .eq('approved', true)
      .eq('is_archived', false)

  if (!error && data) {
    halalIndoRestaurants.value = data
  }

  loadingHalalIndoRestaurants.value = false
}

const muslimFriendlyIndoRestaurants = ref<any[]>([])
const loadingMuslimFriendlyIndoRestaurants = ref(false)

async function fetchMuslimFriendlyIndoRestaurants() {
  loadingMuslimFriendlyIndoRestaurants.value = true

  const { data, error } = await supabase
      .from('locations')
      .select(`
        id,
        name,
        image,
        address,
        location_types ( name )
      `)
      .eq('type_id', 17)
      .eq('approved', true)
      .eq('is_archived', false)

  if (!error && data) {
    muslimFriendlyIndoRestaurants.value = data
  }

  loadingMuslimFriendlyIndoRestaurants.value = false
}

const partnerTrips = ref<any[]>([])
const loadingTrips = ref(false)

async function fetchPartnerTrips() {
  if (body.value.partner_tier !== 'gold') return

  loadingTrips.value = true

  const { data, error } = await supabase
      .from('trips')
      .select(`
      id,
      title,
      title_zh,
      cover_url,
      duration,
      external_url
    `)
      .eq('provider_id', body.value.id)
      .eq('is_active', true)
      .order('created_at', { ascending: false })

  if (!error && data) {
    partnerTrips.value = data
  }

  loadingTrips.value = false
}

const mapsUrl = computed(() =>
  `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${body.value.name} ${body.value.address}`)}`)

// A story this long would push the contact and store cards screens down.
const aboutOpen = ref(false)
const aboutIsLong = computed(() => {
  const about = body.value.about || ''
  return about.length > 180 || about.split('\n').length > 4
})

async function openWebsite() {
  ActivityLogService.log('partner_website_click', {
    partner_id: body.value.id,
    partner_name: body.value.name,
    partner_tier: body.value.partner_tier,
    website: body.value.website
  })

  await Browser.open({
    url: body.value.website,
    windowName: '_self',
    toolbarColor: '#e67e22',
    presentationStyle: 'fullscreen',
  })
}


async function openTrip(trip: any) {

  ActivityLogService.log('partner_trip_click', {
    partner_id: body.value.id,
    partner_name: body.value.name,
    partner_tier: body.value.partner_tier,
    trip_id: trip.id,
    trip_title: trip.title
  })

  await supabase.rpc('increment_trip_view', {
    p_trip_id: trip.id
  })

  await Browser.open({
    url: trip.external_url,
    windowName: '_self',
    toolbarColor: '#e67e22',
    presentationStyle: 'fullscreen',
  })
}


function openCertifiedProduct(p: any) {
  ActivityLogService.log('partner_certified_product_click', {
    partner_id: body.value.id,
    partner_name: body.value.name,
    partner_tier: body.value.partner_tier,
    product_id: p.id,
    product_barcode: p.barcode,
    product_name: p.name
  })

  pushOrBack(router, `/item/${p.barcode}`)
}

function openProducedProduct(p: any) {
  ActivityLogService.log('partner_produced_product_click', {
    partner_id: body.value.id,
    partner_name: body.value.name,
    partner_tier: body.value.partner_tier,
    product_id: p.id,
    product_barcode: p.barcode,
    product_name: p.name
  })

  pushOrBack(router, `/item/${p.barcode}`)
}

function openCertifiedLocation(loc: any) {
  ActivityLogService.log('partner_certified_location_click', {
    partner_id: body.value.id,
    partner_name: body.value.name,
    partner_tier: body.value.partner_tier,
    location_id: loc.id,
    location_name: loc.name
  })

  pushOrBack(router, `/place/${loc.id}`)
}

function openNearbyLocation(loc: any) {
  ActivityLogService.log('partner_nearby_location_click', {
    partner_id: body.value.id,
    partner_name: body.value.name,
    partner_tier: body.value.partner_tier,
    location_id: loc.id,
    location_name: loc.name
  })

  pushOrBack(router, `/place/${loc.id}`)
}

function viewAllNearbyLocations() {
  ActivityLogService.log('partner_nearby_view_more_click', {
    partner_id: body.value.id,
    partner_name: body.value.name,
    partner_slug: body.value.slug
  })
  
  // Use ionRouter to navigate 'back' to the explore tab, ensuring the current view is dismissed
  ionRouter.navigate(`/explore?tag=${body.value.slug}`, 'back', 'replace');
}

function viewAllIndonesianProducts() {
  ActivityLogService.log('partner_indonesian_products_view_more_click', {
    partner_id: body.value.id,
    partner_name: body.value.name
  })

  ionRouter.navigate(`/search?q=IndonesiadiTaiwan`, 'back', 'replace');
}

function viewAllHalalIndoRestaurants() {
  ActivityLogService.log('partner_halal_indo_restaurants_view_more_click', {
    partner_id: body.value.id,
    partner_name: body.value.name
  })

  ionRouter.navigate(`/explore?type=${encodeURIComponent('Halal Indonesian Restaurant')}`, 'back', 'replace');
}

function viewAllMuslimFriendlyIndoRestaurants() {
  ActivityLogService.log('partner_muslim_friendly_indo_restaurants_view_more_click', {
    partner_id: body.value.id,
    partner_name: body.value.name
  })

  ionRouter.navigate(`/explore?type=${encodeURIComponent('Muslim-friendly Indonesian Restaurant')}`, 'back', 'replace');
}


/* ---------------- Lifecycle ---------------- */
onMounted(async () => {
  if (!id) return

  loading.value = true
  await fetchPartner(id)
  loading.value = false
  void PartnerService.isOwner(id).then(v => { isPartnerOwner.value = v })

  // 🔥 Log partner detail open
  ActivityLogService.log('partner_detail_open', {
    partner_id: body.value.id,
    partner_name: body.value.name,
    partner_tier: body.value.partner_tier,
    verified: body.value.verified
  })

  if (body.value.partner_tier === 'gold') {
    fetchCertifiedProducts()
    fetchCertifiedLocations()
    fetchPartnerTrips()
  }
  
  if (body.value.partner_type === 'campus') {
    fetchNearbyLocations()
  }

  if (isBrandPartner.value) {
    fetchBranchLocations()
    fetchStockists()
  }

  if (hasProducedProducts.value) {
    fetchProducedProducts()
  }

  if (body.value.slug === 'kdei-taipei') {
    fetchIndonesianProducts()
    fetchHalalIndoRestaurants()
    fetchMuslimFriendlyIndoRestaurants()
  }
})


</script>


<style scoped>
.header-block {
  text-align: center;
  margin-bottom: 16px;
}

.body-logo {
  width: 120px;
  height: 120px;
  object-fit: contain;
  margin-bottom: 8px;
}

.chip-row {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  justify-content: center;
  margin-bottom: 12px;
}

.scope-inline {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  justify-content: center; /* 👈 inline, not centered */
  margin-bottom: 12px;
}

@media (max-width: 480px) {
  .scope-inline {
    flex-wrap: nowrap;        /* ⛔ no wrap */
    overflow-x: auto;         /* 👉 horizontal scroll */
    justify-content: flex-start;

    padding-bottom: 4px;
    -webkit-overflow-scrolling: touch;
  }

  .scope-inline::-webkit-scrollbar {
    display: none;            /* clean */
  }
}


.scope-chip {
  width: auto;          /* 👈 prevents full width */
  max-width: 100%;
  font-size: 13px;
  padding-inline: 10px; /* tighter */
  white-space: nowrap; /* keeps it compact */
  flex-shrink: 0;             /* 👈 important */
}


.body-description {
  white-space: pre-line;
  font-size: var(--hf-text-body);
  line-height: 1.6;
}

.body-description.clamped {
  display: -webkit-box;
  -webkit-line-clamp: 4;
  line-clamp: 4;
  -webkit-box-orient: vertical;
  overflow: hidden;
}

.about-toggle {
  min-height: 44px;
  padding: 0;
  background: none;
  border: 0;
  font: inherit;
  font-size: var(--hf-text-body);
  font-weight: var(--hf-weight-bold);
  color: var(--hf-carrot-text);
  cursor: pointer;
}

ion-card-title {
  font-size: var(--hf-text-heading);
  font-weight: var(--hf-weight-bold);
}

.quick-actions {
  display: flex;
  gap: 8px;
  margin-bottom: 8px;
}

.quick-action {
  flex: 1;
  min-width: 0;
  min-height: 44px;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  padding: 0 8px;
  border: 1px solid var(--card-border);
  border-radius: 999px;
  background: var(--ion-card-background, #fff);
  color: var(--ion-text-color);
  font: inherit;
  font-size: var(--hf-text-body);
  font-weight: var(--hf-weight-bold);
  text-decoration: none;
  cursor: pointer;
}

.quick-action:first-child {
  background: var(--ion-color-carrot);
  border-color: transparent;
  color: #000;
}

.quick-action ion-icon { flex-shrink: 0; font-size: 18px; }

.program-list {
  padding-left: 16px;
}

.pd-edit-btn { margin-top: 8px; }
.external-link {
  display: inline-block;
  margin-top: 6px;
  color: var(--ion-color-carrot);
}

/* =========================
   Full Bleed Hero Cover
   ========================= */

.hero-cover {
  position: relative;

  /* FULL WIDTH */
  width: 100vw;
  margin-left: calc(-50vw + 50%);
  margin-right: calc(-50vw + 50%);

  /* Rounded bottom edge flows into the content sheet below */
  border-radius: 0 0 var(--radius-xl) var(--radius-xl);
  overflow: hidden;

  margin-bottom: 20px;
  box-shadow: var(--card-shadow);
}


/* Blurred background */
.hero-bg {
  position: absolute;
  inset: 0;
  background-size: cover;
  background-position: center;

  filter: blur(22px);
  transform: scale(1.2);
  opacity: 0.35;
}


/* Foreground content */
.hero-content {
  position: relative;
  z-index: 2;
  height: 100%;

  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;

  text-align: center;
  padding: 16px;
}

/* Center logo */
.hero-logo {
  width: 72px;
  height: 72px;
  box-sizing: border-box;
  object-fit: contain;
  background: #fff;
  border-radius: var(--radius-md);
  padding: 8px;


  box-shadow: 0 8px 24px rgba(0,0,0,0.25);
  margin-bottom: 8px;
}

/* Name */
.body-name {
  margin: 4px 0;
  font-size: var(--hf-text-title);
  font-weight: var(--hf-weight-bold);
  letter-spacing: -0.01em;
}

/* Badge */
.partner-verified-badge {
  margin-top: 4px;
}
/* Fullscreen swiper */
.fullscreen-swiper,
.fullscreen-swiper .swiper-slide,
.fullscreen-swiper .swiper-zoom-container {
  width: 100%;
  height: 100%;
}

.fullscreen-swiper .swiper-slide {
  display: flex;
  justify-content: center;
  align-items: center;
  background: black;
}

.fullscreen-swiper img {
  max-width: 100%;
  max-height: 100%;
  object-fit: contain;
}

/* Floating close button */
.image-modal-close-btn {
  position: absolute;
  top: calc(env(safe-area-inset-top, 0px) + 16px);
  right: 16px;
  z-index: 9999;
}


.loading-overlay {
  position: fixed;
  inset: 0;
  z-index: 9999;

  display: flex;
  align-items: center;
  justify-content: center;

  background: rgba(0, 0, 0, 0.35);
  backdrop-filter: blur(2px);
}

.partner-detail-badge {
  position: relative;
  margin-top: 8px;
  top: 0;
  left: 0;
  padding: 6px 14px;        /* ⬅ gives presence */
  border-radius: 999px;
}


.hero-logo-wrap {
  position: relative;
  border-radius: 14px;
}

.gold-glow-wrap::before {
  content: '';
  position: absolute;
  inset: -12px;
  border-radius: 22px;

  background:
      radial-gradient(
          circle at 30% 30%,
          rgba(255, 215, 0, 0.9),
          transparent 60%
      ),
      radial-gradient(
          circle at 70% 70%,
          rgba(255, 193, 7, 0.6),
          transparent 65%
      );

  filter: blur(8px);
  z-index: 0;
}

.hero-logo {
  position: relative;
  z-index: 1;
}

/* ===============================
   Discover Grid & Item Styles
   =============================== */
.card-header-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  width: 100%;
}

.discover-grid {
  display: grid;
  grid-template-columns: repeat(2, 1fr);
  gap: 12px;
  padding: 4px 0;
}

/* Horizontal Scroll Styles */
.stockist-row {
  display: flex;
  flex-wrap: wrap;
  gap: 16px;
}

.stockist-item {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 6px;
  width: 72px;
}

.stockist-logo {
  width: 56px;
  height: 56px;
  border-radius: 50%;
  object-fit: cover;
  background: #fff;
}

.stockist-name {
  font-size: 12px;
  text-align: center;
  color: var(--ion-color-medium);
}

.discover-scroll {
  display: flex;
  overflow-x: auto;
  overflow-y: hidden;
  scroll-snap-type: x mandatory;
  -webkit-overflow-scrolling: touch;
  scrollbar-width: none;
  -ms-overflow-style: none;
  margin: 0 -8px; /* Slight bleed */
  padding: 8px;
}

.discover-scroll::-webkit-scrollbar {
  display: none;
}

.discover-track {
  display: flex;
  gap: 14px;
}

.discover-item {
  margin: 0;
  border-radius: var(--radius-lg);
  overflow: hidden;
  box-shadow: var(--card-shadow);
  border: 1px solid var(--card-border);
  position: relative;
  transition: transform 0.2s cubic-bezier(0.2, 0, 0, 1), box-shadow 0.2s ease;
}

.discover-item:hover {
  box-shadow: var(--card-shadow-hover);
}

.discover-item--scroll {
  flex: 0 0 240px; /* Fixed width for scrolling cards */
  scroll-snap-align: center;
}


.discover-item:active {
  transform: scale(0.97);
}

.discover-img {
  width: 100%;
  height: 130px;
  object-fit: cover;
  border-radius: 0;
}

.discover-label {
  padding: 10px 12px;
  display: flex;
  flex-direction: column;
  align-items: center;
  text-align: center;
}

.name-row {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  width: 100%;
}

.discover-name {
  margin: 0;
  font-size: 0.9rem;
  font-weight: 700;
  color: var(--ion-color-dark);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  text-align: center;
}

.discover-label p {
  margin: 2px 0 0;
  font-size: 0.75rem;
  color: var(--ion-color-medium);
}

.distance-label {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 3px;
  color: var(--ion-color-carrot) !important;
  font-weight: 600;
  margin-top: 6px !important;
  width: 100%;
}

.distance-label ion-icon {
  font-size: 14px;
}

.added-label {
  opacity: 0.8;
  font-size: 0.7rem !important;
  display: block;
  width: 100%;
  text-align: center;
}

.home-partner-verified {
  color: var(--ion-color-carrot);
  font-size: 16px;
  flex-shrink: 0;
  display: flex;
}

/* Tier Badges */
.tier-badge {
  position: absolute;
  top: 8px;
  left: 8px;
  z-index: 2;
  padding: 4px 8px;
  border-radius: 8px;
  font-size: 0.65rem;
  font-weight: 800;
  display: flex;
  align-items: center;
  gap: 3px;
  box-shadow: 0 4px 8px rgba(0,0,0,0.15);
  text-transform: uppercase;
}

.tier-badge.gold {
  background: linear-gradient(135deg, #f59e0b 0%, #fbbf24 100%);
  color: #fff;
}

.tier-badge.silver {
  background: linear-gradient(135deg, #64748b 0%, #94a3b8 100%);
  color: #fff;
}

.tier-badge.bronze {
  background: linear-gradient(135deg, #92400e 0%, #b45309 100%);
  color: #fff;
}

/* Tier Cards Glow & Border */
.tier-card-gold { border: 1.5px solid #fbbf24; }
.tier-card-silver { border: 1.5px solid #94a3b8; }

/* Premium Flare */
.premium-flare {
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  bottom: 0;
  pointer-events: none;
  overflow: hidden;
  z-index: 1;
}

.premium-flare::after {
  content: '';
  position: absolute;
  top: -100%;
  left: -100%;
  width: 300%;
  height: 300%;
  background: linear-gradient(
    135deg,
    rgba(255, 255, 255, 0) 0%,
    rgba(255, 255, 255, 0) 45%,
    rgba(255, 255, 255, 0.4) 50%,
    rgba(255, 255, 255, 0) 55%,
    rgba(255, 255, 255, 0) 100%
  );
  animation: flare-slide 4s infinite linear;
}

@keyframes flare-slide {
  0% { transform: translate(-10%, -10%); }
  100% { transform: translate(10%, 10%); }
}
</style>
