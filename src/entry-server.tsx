import { renderToString } from 'react-dom/server';
import App, { type PrivacyPageRoute } from './App';

export function renderPageHtml(route: PrivacyPageRoute): string {
  return renderToString(<App initialRoute={route} />);
}
