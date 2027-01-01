import '@fontsource-variable/inter/wght.css';
import './styles/tokens.css';
import './styles/base.css';
import './styles/editor.css';
import { createPinia } from 'pinia';
import PrimeVue from 'primevue/config';
import ToastService from 'primevue/toastservice';
import Tooltip from 'primevue/tooltip';
import { createApp } from 'vue';
import App from './App.vue';
import { createAppRouter } from './router';
import { theme } from './styles/primevue-theme';

createApp(App)
  .use(createPinia())
  .use(PrimeVue, { theme })
  .use(ToastService)
  .directive('tooltip', Tooltip)
  .use(createAppRouter())
  .mount('#app');
