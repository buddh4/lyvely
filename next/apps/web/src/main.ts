import 'reflect-metadata';
import './tailwind.css';
import { LyvelyWebApp } from '@lyvely-next/web';

new LyvelyWebApp({
  baseUrl: window.location.origin,
  apiUrl: `${window.location.origin}/rpc`,
  env: import.meta.env.DEV ? 'development' : 'production',
})
  .init('#app')
  .catch((err) => console.error(err));
