import { criarApp } from './app.ts';

const porta = Number(process.env.PORT || 3000);
const host = process.env.HOST || '127.0.0.1';
criarApp().listen(porta, host, () => console.log(`StockFlow disponível em http://${host}:${porta}`));
