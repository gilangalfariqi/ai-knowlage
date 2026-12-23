import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { BrowserRouter, Route, Routes } from 'react-router-dom';
import { Layout } from './components/Layout.js';
import { I18nProvider } from './i18n/I18nContext.js';
import { AdapterHealthPage } from './pages/AdapterHealthPage.js';
import { AutomationPage } from './pages/AutomationPage.js';
import { DashboardPage } from './pages/DashboardPage.js';
import { HandoffPage } from './pages/HandoffPage.js';
import { KnowledgePage } from './pages/KnowledgePage.js';
import { PlaygroundPage } from './pages/PlaygroundPage.js';
import { PolicyPage } from './pages/PolicyPage.js';
import { ProjectsPage } from './pages/ProjectsPage.js';
import { SessionsPage } from './pages/SessionsPage.js';
import { SkillsPage } from './pages/SkillsPage.js';
import { WebCachePage } from './pages/WebCachePage.js';

export function AppRoutes() {
  return (
    <I18nProvider>
      <Layout>
        <Routes>
          <Route path="/" element={<DashboardPage />} />
          <Route path="/projects" element={<ProjectsPage />} />
          <Route path="/knowledge" element={<KnowledgePage />} />
          <Route path="/playground" element={<PlaygroundPage />} />
          <Route path="/policy" element={<PolicyPage />} />
          <Route path="/handoff" element={<HandoffPage />} />
          <Route path="/sessions" element={<SessionsPage />} />
          <Route path="/web-cache" element={<WebCachePage />} />
          <Route path="/automation" element={<AutomationPage />} />
          <Route path="/skills" element={<SkillsPage />} />
          <Route path="/adapters" element={<AdapterHealthPage />} />
        </Routes>
      </Layout>
    </I18nProvider>
  );
}

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: 1,
      staleTime: 10_000,
    },
  },
});

export function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <AppRoutes />
      </BrowserRouter>
    </QueryClientProvider>
  );
}
