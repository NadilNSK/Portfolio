import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import Navbar from './components/Navbar';
import Hero from './components/Hero';
import About from './components/About';
import Education from './components/Education';
import Projects from './components/Projects';
import Skills from './components/Skills';
import Contact from './components/Contact';
import CircuitBackground from './components/CircuitBackground';
import { requestEffectFrame, cancelEffectFrame } from './animations/effectFrames.js';
import {
  getProjectSlugFromPath,
  isAdminRoute,
  isProjectsBaseRoute,
  normalizePathname,
} from './lib/routes.js';
import './index.css';

const AdminDashboard = lazy(() => import('./components/admin/AdminDashboard'));

function App() {
  const [pathname, setPathname] = useState(() => (
    typeof window !== 'undefined' ? window.location.pathname : '/'
  ));
  const [historyCategory, setHistoryCategory] = useState(() => (
    typeof window !== 'undefined' ? (window.history?.state?.projectCategory || null) : null
  ));
  const [activeSection, setActiveSection] = useState('home');
  const adminMode = isAdminRoute(pathname);
  const routeProjectSlug = getProjectSlugFromPath(pathname);
  const routeIsProjects = Boolean(routeProjectSlug) || isProjectsBaseRoute(pathname);

  const programmaticNavRef = useRef(false);
  const initialProjectScrollDoneRef = useRef(!routeIsProjects);

  useEffect(() => {
    const syncPath = (event) => {
      programmaticNavRef.current = false;
      setPathname(window.location.pathname);
      setHistoryCategory(event?.state?.projectCategory || null);
    };
    window.addEventListener('popstate', syncPath);
    return () => window.removeEventListener('popstate', syncPath);
  }, []);

  const handleProjectPathChange = useCallback((nextPath, { replace = false, state = null } = {}) => {
    const normalizedNext = normalizePathname(nextPath);
    if (typeof window !== 'undefined' && window.history) {
      const normalizedCurrent = normalizePathname(window.location.pathname);
      if (normalizedCurrent !== normalizedNext) {
        const method = replace ? 'replaceState' : 'pushState';
        window.history[method](state || {}, '', normalizedNext);
      }
    }
    programmaticNavRef.current = true;
    setPathname(normalizedNext);
    setHistoryCategory(state?.projectCategory || null);
  }, []);

  useEffect(() => {
    if (adminMode || !routeIsProjects) return undefined;
    if (programmaticNavRef.current) {
      programmaticNavRef.current = false;
      return undefined;
    }
    const hash = window.location.hash;
    if (hash && hash !== '#projects') return undefined;

    const frameId = window.requestAnimationFrame(() => {
      const projectsSection = document.getElementById('projects');
      if (!projectsSection) return;
      projectsSection.classList.add('show');

      const isInitialDirectLoad = !initialProjectScrollDoneRef.current;
      initialProjectScrollDoneRef.current = true;

      if (!isInitialDirectLoad) {
        const rect = projectsSection.getBoundingClientRect();
        const alreadyVisible = rect.top < window.innerHeight * 0.6 && rect.bottom > 120;
        if (alreadyVisible) return;
      }

      const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
      projectsSection.scrollIntoView({
        behavior: isInitialDirectLoad || reduced ? 'auto' : 'smooth',
        block: 'start',
      });
    });

    return () => window.cancelAnimationFrame(frameId);
  }, [adminMode, pathname, routeIsProjects]);

  useEffect(() => {
    if (adminMode) return undefined;
    const sections = [...document.querySelectorAll('section')];
    const navbar = document.querySelector('.navbar');
    let headerHeight = navbar?.offsetHeight || 80;
    const update = () => {
      const marker = window.scrollY + headerHeight + 32;
      let current = sections[0]?.id || 'home';
      for (const section of sections) {
        if (section.offsetTop <= marker) current = section.id;
      }
      if (window.scrollY + window.innerHeight >= document.documentElement.scrollHeight - 2) {
        current = sections[sections.length - 1]?.id || current;
      }
      setActiveSection(current);
    };
    const queue = () => requestEffectFrame(update);
    const resized = () => { headerHeight = navbar?.offsetHeight || 80; queue(); };
    const observer = new ResizeObserver(resized);
    sections.forEach(section => observer.observe(section));
    if (navbar) observer.observe(navbar);
    window.addEventListener('scroll', queue, { passive: true });
    window.addEventListener('resize', resized, { passive: true });
    update();
    return () => {
      cancelEffectFrame(update);
      observer.disconnect();
      window.removeEventListener('scroll', queue);
      window.removeEventListener('resize', resized);
    };
  }, [adminMode]);

  useEffect(() => {
    if (adminMode) return undefined;
    const sections = [...document.querySelectorAll('section:not(.home)')];
    const preference = window.matchMedia('(prefers-reduced-motion: reduce)');
    let observer;
    const reveal = () => {
      observer?.disconnect();
      if (preference.matches || !('IntersectionObserver' in window)) {
        sections.forEach(section => section.classList.add('show'));
        return;
      }
      observer = new IntersectionObserver(entries => {
        entries.forEach(entry => {
          if (entry.isIntersecting) {
            entry.target.classList.add('show');
            observer.unobserve(entry.target);
          }
        });
      }, { threshold: 0, rootMargin: '0px 0px -32px 0px' });
      sections.forEach(section => {
        if (!section.classList.contains('show')) {
          section.classList.add('reveal-section');
          observer.observe(section);
        }
      });
    };
    reveal();
    preference.addEventListener('change', reveal);
    return () => {
      observer?.disconnect();
      preference.removeEventListener('change', reveal);
    };
  }, [adminMode]);

  if (adminMode) {
    return (
      <Suspense fallback={
        <main className="admin-auth-shell" style={{ minHeight: '100svh', display: 'grid', placeItems: 'center', background: '#101010', color: '#c8d2cc' }}>
          <p>Loading Admin Console...</p>
        </main>
      }>
        <AdminDashboard />
      </Suspense>
    );
  }

  return (
    <>
      <CircuitBackground />
      <Navbar activeSection={activeSection} />
      <Hero />
      <About />
      <Education />
      <Projects
        routeProjectSlug={routeProjectSlug}
        routeCategory={historyCategory}
        onProjectPathChange={handleProjectPathChange}
      />
      <Skills />
      <Contact />
    </>
  );
}

export default App;
