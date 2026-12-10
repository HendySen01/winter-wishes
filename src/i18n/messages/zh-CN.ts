import type en from './en'

export default {
  meta: {
    title: 'Winter Wishes — 圣诞心愿',
    description: '一点冬日魔法，只为你而来。由点点星光构成的可交互 3D 圣诞树。',
  },
  language: {
    label: '语言',
    chinese: '简体中文',
    english: 'English',
  },
  scene: {
    title: '圣诞{accent}',
    accent: '心愿',
    subtitle: '一点冬日魔法，只为你而来。',
    interactive: '可交互的 3D 圣诞树',
    loading: '正在加载冬日场景…',
    forming: '圣诞树正在成形。',
    ready: '圣诞树已生成。',
    reconnecting: '3D 场景已暂停，正在重新连接图形设备…',
    unavailable:
      '3D 场景需要 WebGL 2。请尝试启用硬件加速，或在支持 WebGL 2 的浏览器中打开此页。',
  },
  controls: {
    label: '场景控制',
    replay: '重新生成',
    replayLabel: '重新生成圣诞树',
    pause: '暂停',
    pauseLabel: '暂停旋转',
    resume: '继续',
    resumeLabel: '继续旋转',
    reset: '重置视角',
    fullscreen: '全屏',
    exitFullscreen: '退出全屏',
    exitShort: '退出',
    expand: '展开',
    expandLabel: '展开场景',
    exitExpanded: '退出展开视图',
  },
  help: {
    drag: '拖动旋转',
    scroll: '滚轮缩放',
    swipe: '滑动旋转',
    pinch: '双指缩放',
    keyboard: '使用方向键旋转，使用加号键和减号键缩放。',
  },
} satisfies typeof en
