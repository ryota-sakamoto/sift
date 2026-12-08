import { BrowserRouter, Navigate, Route, Routes } from 'react-router';
import { SWRConfig } from 'swr';
import { AdminPage } from './pages/AdminPage';
import { BookmarksPage } from './pages/BookmarksPage';
import { DiscoverPage } from './pages/DiscoverPage';

export function App() {
  return (
    <SWRConfig value={{ revalidateOnFocus: false }}>
      <BrowserRouter>
        <Routes>
          <Route path="/" element={<DiscoverPage />} />
          <Route path="/bookmarks" element={<BookmarksPage />} />
          <Route path="/admin" element={<AdminPage />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </BrowserRouter>
    </SWRConfig>
  );
}
