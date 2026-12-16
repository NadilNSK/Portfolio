-- ============================================================================
-- Seed Migration: Existing 5 Verified Portfolio Projects
-- Run this in Supabase SQL Editor AFTER running supabase/schema.sql.
-- Idempotent: safely upserts by unique slug without creating duplicates.
-- ============================================================================

insert into public.projects (
  slug,
  title,
  category,
  short_summary,
  detailed_description,
  thumbnail_url,
  screenshots,
  key_features,
  frontend_tech,
  backend_tech,
  database_tech,
  tools_apis,
  github_url,
  live_demo_url,
  is_featured,
  status,
  display_order
)
values
  (
    'developer-portfolio-website',
    'Developer Portfolio Website',
    'Web Portfolio',
    'Interactive personal developer portfolio featuring a WebGL 3D particle portrait, radial skills network, animated PCB visuals, and dynamic project showcase.',
    'A React and Vite personal portfolio designed to showcase software engineering work with interactive visuals and clean architecture. It pairs a Three.js GLSL particle portrait with cursor tracking, a radial CPU-inspired skills explorer across 5 categories, HTML5 Canvas circuit animations, SVG PCB education traces, and a validated FormSubmit AJAX contact workflow.',
    '/project1.png',
    '["/project1.png"]'::jsonb,
    array[
      'Interactive 3D WebGL particle portrait with cursor head-tracking and reveal toggle',
      'Radial CPU-inspired Skills visualization spanning 5 categories and 14 technologies',
      'Animated HTML5 Canvas circuit-board backdrop and SVG PCB education traces',
      'Same-origin PDF CV download and validated FormSubmit AJAX contact workflow',
      'Responsive scrollspy navigation with prefers-reduced-motion accessibility support'
    ],
    array['React', 'Vite', 'JavaScript', 'HTML5', 'CSS3', 'Three.js'],
    array[]::text[],
    array[]::text[],
    array['FormSubmit API', 'Boxicons', 'Devicon', 'Oxlint'],
    'https://github.com/NadilNSK/Portfolio',
    'https://portfolio-nadil3.vercel.app',
    true,
    'published',
    1
  ),
  (
    'web-mcu4u',
    'WEB MCU4U',
    'Frontend Web Application',
    'Multi-page Marvel Cinematic Universe catalog with 3D poster carousels, dynamic backdrop switching, Swiper sliders, and client-side search filtering.',
    'A multi-page static web catalog dedicated to the Marvel Cinematic Universe across Home, Films, TV Shows, Upcoming, and News views. Materialize 3D poster carousels dynamically swap full-screen backdrops, title logos, metadata, and synopses, while Swiper.js powers hero sliders and a URL-synced search bar filters catalog cards on the client.',
    '/project2.png',
    '["/project2.png"]'::jsonb,
    array[
      'Multi-page MCU catalog covering Home, Films, TV Shows, Upcoming, and News views',
      'Materialize 3D poster carousels dynamically updating full-screen backdrops, title logos, and synopses',
      'Swiper.js hero banner sliders across featured catalog sections',
      'Client-side URL-synced search and instant card filtering across titles'
    ],
    array['HTML5', 'CSS3', 'JavaScript', 'Materialize CSS', 'jQuery', 'Swiper.js'],
    array[]::text[],
    array[]::text[],
    array['Font Awesome'],
    'https://github.com/NadilNSK/Web_MCU4U',
    '',
    false,
    'published',
    2
  ),
  (
    'my-home-design',
    'My Home Design',
    'Architecture & Web Design',
    'A professional and modern architecture website designed to showcase building plans, interior designs, and construction services.',
    'A professional and modern architecture website designed to showcase building plans, interior designs, and construction services.',
    '/project3.png',
    '["/project3.png"]'::jsonb,
    array[]::text[],
    array[]::text[],
    array[]::text[],
    array[]::text[],
    array[]::text[],
    'https://github.com/NadilNSK/MyHomeDesign',
    '',
    false,
    'published',
    3
  ),
  (
    'traffix',
    'TraffiX',
    'Smart Systems & AI Prototype',
    'Next.js App Router web portal prototype for the TraffiX traffic administration interface, featuring admin sign-in and officer registration UI views.',
    'A Next.js and TypeScript frontend portal prototype built for the TraffiX capstone project. The repository implements dark-mode Admin Secure Portal sign-in and Field Portal Access officer registration interfaces styled with Tailwind CSS v4, alongside a modular App Router directory structure prepared for dashboard, live camera, analytics, panel access, and settings modules.',
    '/project4.png',
    '["/project4.png"]'::jsonb,
    array[
      'Dark-mode Admin Secure Portal sign-in interface with Institutional Secret Admin Key and auth tabs',
      'Field Portal Access officer registration UI built with Tailwind CSS v4',
      'Modular Next.js App Router scaffold structured for Dashboard, LiveCamera, Analytics, PanelAccess, and Settings routes'
    ],
    array['Next.js', 'React', 'TypeScript', 'Tailwind CSS'],
    array[]::text[],
    array[]::text[],
    array['ESLint'],
    'https://github.com/NadilNSK/Capstone-Project',
    '',
    true,
    'published',
    4
  ),
  (
    'viduneth',
    'Viduneth',
    'EdTech Platform',
    'React and TypeScript education portal UI for G.C.E. O/L and A/L students featuring multi-route dashboards, study resources, and an AI doubt-solver interface.',
    'A responsive React, TypeScript, and Vite frontend web application designed for Sri Lankan G.C.E. O/L and A/L learners with English and Sinhala typography support. Built with React Router DOM and Tailwind CSS v4, it provides multi-route student portal screens including Dashboard, My Classes, Mark Analyze diagnostics, Notes & Resources, Notices & Circulars, Official Store, authentication screens, and the VIDU AI Doubt Solver interface.',
    '/project5.png',
    '["/project5.png"]'::jsonb,
    array[
      'Responsive landing page tailored for G.C.E. O/L and A/L academic programs with English and Sinhala typography',
      'Multi-route React Router student portal covering Dashboard, My Classes, Mark Analyze diagnostics, and Student Profile',
      'Dedicated Notes & Resources, Notices & Circulars, and Official Store interface views',
      'VIDU AI Doubt Solver UI with prompt input and quick-prompt chips for Physics and Mathematics',
      'Student Sign-In and Registration screens wired into dashboard navigation'
    ],
    array['React', 'TypeScript', 'Vite', 'React Router', 'Tailwind CSS'],
    array[]::text[],
    array[]::text[],
    array['PostCSS', 'Material Symbols', 'Oxlint'],
    'https://github.com/NadilNSK/Viduneth',
    '',
    true,
    'published',
    5
  )
on conflict (slug) do update set
  title = excluded.title,
  category = excluded.category,
  short_summary = excluded.short_summary,
  detailed_description = excluded.detailed_description,
  thumbnail_url = excluded.thumbnail_url,
  screenshots = excluded.screenshots,
  key_features = excluded.key_features,
  frontend_tech = excluded.frontend_tech,
  backend_tech = excluded.backend_tech,
  database_tech = excluded.database_tech,
  tools_apis = excluded.tools_apis,
  github_url = excluded.github_url,
  live_demo_url = excluded.live_demo_url,
  is_featured = excluded.is_featured,
  status = excluded.status,
  display_order = excluded.display_order;
