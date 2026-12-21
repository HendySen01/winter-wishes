<script setup lang="ts">
import { onMounted, ref, watch } from 'vue'
import { ArrowLeft, ArrowRight, Sparkle } from '@lucide/vue'
import { useI18n } from 'vue-i18n'
import LocaleSwitch from './LocaleSwitch.vue'
import PrivacyLink from './PrivacyLink.vue'

const props = defineProps<{
  box: boolean
  recipient: string
  opening: boolean
  canEdit: boolean
  disclose?: boolean
  checking?: boolean
}>()
const emit = defineEmits<{ open: []; skip: []; back: [] }>()
const { t } = useI18n()
const openButton = ref<HTMLButtonElement>()
const skipButton = ref<HTMLButtonElement>()
onMounted(() => openButton.value?.focus({ preventScroll: true }))
watch(
  () => props.opening,
  () => skipButton.value?.focus({ preventScroll: true }),
  { flush: 'post' },
)
</script>

<template>
  <section
    class="gift-gate"
    :class="{ 'is-opening': opening, 'box-gate': box, 'shared-gate': disclose }"
    aria-labelledby="gift-title"
  >
    <header class="gift-masthead">
      <button
        v-if="canEdit"
        type="button"
        class="editor-button"
        @click="emit('back')"
      >
        <ArrowLeft :size="16" aria-hidden="true" />{{ t('editor.return') }}
      </button>
      <LocaleSwitch />
    </header>
    <div class="gift-content">
      <div class="gift-intro">
        <p v-if="recipient.trim()" class="gift-recipient" dir="auto">
          {{ t('gift.recipient', { name: recipient }) }}
        </p>
        <h1 id="gift-title">{{ t('gift.title') }}</h1>
        <p v-if="disclose" id="disclosure">
          {{ t('cloud.disclosure') }} <PrivacyLink />
        </p>
        <p v-else>{{ t('gift.intro') }}</p>
      </div>
      <button
        ref="openButton"
        type="button"
        class="gift-envelope"
        :aria-label="t('gift.open')"
        :aria-describedby="disclose ? 'disclosure' : undefined"
        :disabled="opening || checking"
        @click="emit('open')"
      >
        <span v-if="box" class="box-stage" aria-hidden="true">
          <span class="parcel">
            <span class="box-light"></span>
            <span class="box-wall"></span><span class="box-wall side"></span>
            <span class="box-lid"
              ><span class="box-wall"></span><span class="box-wall side"></span
              ><span class="lid-top"></span><span class="bow"></span
            ></span> </span
        ></span>
        <span v-else class="envelope-art" aria-hidden="true">
          <span class="envelope-back"></span
          ><span class="envelope-paper"></span>
          <span class="envelope-folds"></span
          ><span class="envelope-flap"></span>
          <span class="envelope-seal"
            ><Sparkle :size="23" :stroke-width="1.2"
          /></span>
        </span>
        <span v-if="!opening" class="editor-button gift-open-button">
          {{ t(checking ? 'cloud.loading' : 'gift.open')
          }}<ArrowRight :size="16" aria-hidden="true" />
        </span>
      </button>
      <div v-if="opening" class="gift-buttons">
        <button
          ref="skipButton"
          type="button"
          class="editor-button"
          @click="emit('skip')"
        >
          {{ t('gift.skip') }}
        </button>
      </div>
    </div>
  </section>
</template>
<style scoped>
#disclosure {
  line-height: 1.55;
  max-width: 32em;
  margin: 12px auto 0;
  text-wrap: balance;
}
.shared-gate {
  overflow: auto;
  grid-template-rows: auto minmax(min-content, 1fr);
}
@media (max-height: 470px) and (min-width: 540px) {
  .shared-gate .gift-content {
    grid-template-columns: minmax(0, 1fr) minmax(190px, 40%);
    max-width: 720px;
    justify-self: center;
  }
  .shared-gate .gift-envelope {
    width: 155px;
    gap: 10px;
  }
}
.box-gate {
  background: radial-gradient(
    ellipse at 50% 62%,
    #361323,
    #100914 43%,
    #050409 80%
  );
}
.box-stage {
  font-size: min(17vh, 32vw, 144px);
  width: 1em;
  height: 1.52em;
  position: relative;
  perspective: 6em;
}
.ice-gate {
  background: radial-gradient(
    ellipse at 50% 60%,
    #342239,
    #120f21 44%,
    #07070f 80%
  );
}
.ice-gate .box-stage {
  filter: hue-rotate(-36deg) saturate(0.57) brightness(1.24);
}
.parcel,
.parcel span {
  position: absolute;
  display: block;
}
.parcel,
.box-lid {
  transform-style: preserve-3d;
  width: 1em;
  left: 0;
}
.parcel {
  top: 0.46em;
  height: 0.76em;
  transform: rotateX(-19deg) rotateY(-31deg);
  transition: transform 0.7s ease;
}
.gift-envelope:hover:not(:disabled) .parcel {
  transform: rotateX(-21deg) rotateY(-22deg) translateY(-0.04em);
}
.box-wall,
.lid-top {
  width: 1em;
  height: 100%;
  left: 0;
  top: 0;
  background:
    linear-gradient(
      90deg,
      transparent 40%,
      #f7b289 40%,
      #ffeaca 46%,
      #ce876a 58%,
      #ffe4be 60%,
      transparent 60%
    ),
    linear-gradient(125deg, #dc718c, #9b2c53 52%, #55152d);
  box-shadow:
    inset 0 0 0 1px #ffccac91,
    inset 0 0 0.12em #49091f;
  transform: translateZ(0.5em);
}
.side {
  transform: rotateY(90deg) translateZ(0.5em);
  filter: brightness(0.74);
}
.box-lid {
  height: 0.21em;
  top: -0.16em;
  transform: scale3d(1.06, 1, 1.06);
}
.lid-top {
  height: 1em;
  transform: rotateX(90deg) translateZ(0.5em);
  filter: brightness(1.3);
}
.bow {
  top: -0.13em;
  left: 0.43em;
  width: 0.15em;
  height: 0.15em;
  background: #ffd5ab;
  border-radius: 50%;
  box-shadow: 0 0 0.13em #ffad7a;
}
.bow::before,
.bow::after {
  content: '';
  position: absolute;
  bottom: 0.06em;
  width: 0.28em;
  height: 0.16em;
  border: 0.043em solid #ffca99;
  border-radius: 70% 45% 65% 10%;
  box-shadow:
    inset 0 0 0.04em #ec8150,
    0 0.02em 0.02em #782131;
}
.bow::before {
  left: 0.08em;
  transform: rotate(-22deg);
}
.bow::after {
  right: 0.08em;
  transform: scaleX(-1) rotate(-22deg);
}
.box-light {
  width: 0.36em;
  height: 0.36em;
  left: 0.32em;
  top: 0.02em;
  border-radius: 50%;
  background: white;
  box-shadow:
    0 0 0.12em #fff,
    0 0 0.36em 0.15em #ffa6b6,
    0 0 1em 0.5em #ff558f;
  opacity: 0.38;
}
.is-opening .box-stage {
  animation: depart 1.6s ease both;
}
@keyframes depart {
  85% {
    opacity: 1;
  }
  100% {
    opacity: 0.45;
  }
}
.is-opening .box-lid {
  animation: lift 1.35s ease-in-out both;
}
.is-opening .box-light {
  animation: awaken 1.6s ease both;
}
@keyframes lift {
  0% {
    transform: scale3d(1.06, 1, 1.06);
  }
  55% {
    transform: translate3d(-0.26em, -0.72em, -0.16em) rotateZ(-18deg);
  }
  100% {
    transform: translate3d(-1.23em, -0.28em, -0.56em) rotateZ(-57deg);
    opacity: 0;
  }
}
@keyframes awaken {
  0% {
    opacity: 0.25;
    transform: scale(0.3);
  }
  55% {
    opacity: 1;
    transform: translateY(-0.24em) scale(0.74);
  }
  100% {
    opacity: 1;
    transform: translateY(-0.72em) scale(0.9);
  }
}
@media (prefers-reduced-motion: reduce) {
  .parcel {
    transition: none;
  }
}
</style>
