import { createApp } from 'vue'
import { createPinia } from 'pinia'
import App from './App.vue'
import router from './router'
import { restoreSession } from './api/client'
import './style.css'

// 先恢复「记住登录」的会话，再挂载 —— 否则首帧守卫会把已登录的人踢回登录页。
restoreSession()

// 后台启动：与主站那套「致命错误自救层」无关 —— 后台跑在桌面浏览器，
// 出错直接看控制台即可，不需要给运营弹一个清档面板（那反而更危险）。
createApp(App).use(createPinia()).use(router).mount('#app')
