/** Routes and the app root (T044). */
import { Route, Routes } from 'react-router';
import { Layout } from './components/Layout.js';
import { Chapter } from './screens/Chapter.js';
import { CourseSelect } from './screens/CourseSelect.js';
import { CourseOverview } from './screens/CourseOverview.js';
import { NotFound } from './screens/NotFound.js';
import { Placement } from './screens/Placement.js';
import { Progress } from './screens/Progress.js';
import { Settings } from './screens/Settings.js';
import { PlacementResult } from './screens/PlacementResult.js';
import { Session } from './screens/Session.js';
import { Summary } from './screens/Summary.js';
import { Setup } from './screens/Setup.js';
import { Sources } from './screens/Sources.js';

export function AppRoutes() {
  return (
    <Layout>
      <Routes>
        <Route path="/" element={<CourseSelect />} />
        <Route path="/courses/:courseId" element={<CourseOverview />} />
        <Route path="/courses/:courseId/sources" element={<Sources />} />
        <Route path="/chapters/:chapterId" element={<Chapter />} />
        <Route path="/session/:id" element={<Session />} />
        <Route path="/session/:id/summary" element={<Summary />} />
        <Route path="/placement/:id" element={<Placement />} />
        <Route path="/placement/:id/result" element={<PlacementResult />} />
        <Route path="/setup" element={<Setup />} />
        <Route path="/progress" element={<Progress />} />
        <Route path="/settings" element={<Settings />} />
        <Route path="*" element={<NotFound />} />
      </Routes>
    </Layout>
  );
}
