import '@fontsource-variable/inter/wght.css';
import './styles/tokens.css';
import './styles/base.css';
import { createPinia } from 'pinia';
import PrimeVue from 'primevue/config';
import Tooltip from 'primevue/tooltip';
import { createApp } from 'vue';
import App from './App.vue';
import { theme } from './styles/primevue-theme';

createApp(App).use(createPinia()).use(PrimeVue, { theme }).directive('tooltip', Tooltip).mount('#app');
