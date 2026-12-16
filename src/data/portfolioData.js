export const navLinks = [
  { id: 'home', title: 'Home' },
  { id: 'about', title: 'About' },
  { id: 'education', title: 'Education' },
  { id: 'projects', title: 'Projects' },
  { id: 'skills-grid', title: 'Skills' },
  { id: 'contact', title: 'Contact' }
];

export const heroData = {
  name: "Nadil Nandinu",
  description: "Computing and Information Systems undergraduate at Sabaragamuwa University of Sri Lanka, focused on full-stack development, AI integration, and responsive UI/UX.",
  cvUrl: '/nadil-nandinu-cv.pdf',
  cvFilename: 'Nadil-Nandinu-CV.pdf',
  jobTitles: [
    'Developer',
    'Software Engineer',
    'Full Stack Developer'
  ],
  socials: [
    { icon: "bx bxl-github", link: "https://github.com/NadilNSK" },
    { icon: "bx bxl-linkedin", link: "https://www.linkedin.com/in/nadil-nandinu-40905132b/" }
  ]
};

export const aboutData = {
  role: 'Full Stack Developer Intern',
  description: "I'm Nadil Nandinu, a BSc (Hons) in Computing and Information Systems undergraduate at Sabaragamuwa University of Sri Lanka. I build full-stack applications with React, Next.js, Node.js, Python, and Java, and work on AI integration, computer vision with YOLOv8, and responsive UI/UX design. I enjoy collaborating in Agile teams to create scalable applications and practical digital solutions.",
};

// Qualifications and credential links taken from the supplied CV.
export const educationData = [
  {
    id: 'sabaragamuwa-computing',
    level: 'Higher education',
    qualification: 'BSc (Hons) in Computing and Information Systems',
    institution: 'Sabaragamuwa University of Sri Lanka',
    location: 'Belihuloya, Sri Lanka',
    period: '2024 - Present',
    status: 'In progress',
    summary: 'Currently pursuing an honours degree in Computing and Information Systems.',
    highlights: [],
    curriculum: [],
    semesters: [],
  },
  {
    id: 'ananda-sastralaya-advanced-level',
    level: 'Secondary education',
    qualification: 'G.C.E. Advanced Level - Physical Stream',
    institution: 'Ananda Sastralaya National School',
    location: 'Kalutara, Sri Lanka',
    period: '2020 - 2022',
    status: 'Completed',
    summary: 'Advanced Level studies in the Physical Stream.',
    highlights: [],
    curriculum: [],
    semesters: [],
  },
];

export const certificationsData = [
  {
    id: 'agentic-ai-fundamentals',
    level: 'Certification',
    title: 'Agentic AI Fundamentals: Architectures, Frameworks, and Applications',
    credentialUrl: 'https://lnkd.in/p/gppTGcvP',
  },
  {
    id: 'sliot-challenge-2026',
    level: 'Competition achievement',
    title: 'University Category of the SLIoT Challenge 2026',
    credentialUrl: 'https://drive.google.com/file/d/1st9qb9eRCaG7neDg0ofaFdvCFQM_ekF7/view?usp=drive_link',
  },
  {
    id: 'moraxtreme-10',
    level: 'Competition achievement',
    title: 'MoraXtreme 10.0',
    credentialUrl: 'https://drive.google.com/file/d/10Hj1W4xLwyOI9UhK3pSKcJim-g41Usuc/view?usp=drive_link',
  },
];

export const projectsData = [
  {
    id: 1,
    title: "Portfolio Website",
    description: "A responsive personal portfolio website built with HTML, CSS, and JavaScript.",
    image: "/project1.png",
    link: "https://github.com/NadilNSK/Portfolio"
  },
  {
    id: 2,
    title: "WEB MCU4U",
    description: "A dynamic movie update website dedicated to the Marvel Cinematic Universe, featuring the latest news, trailers, and series info.",
    image: "/project2.png",
    link: "https://github.com/NadilNSK/Web_MCU4U"
  },
  {
    id: 3,
    title: "My Home Design",
    description: "A professional and modern architecture website designed to showcase building plans, interior designs, and construction services.",
    image: "/project3.png",
    link: "https://github.com/NadilNSK/MyHomeDesign"
  },
  {
    id: 4,
    title: "TraffiX",
    description: "An AI-powered traffic monitoring and violation detection system that uses real-time video analytics to manage intersections.",
    image: "/project4.png",
    link: "https://github.com/NadilNSK/Capstone-Project"
  },
  {
    id: 5,
    title: "Viduneth",
    description: "A comprehensive education platform for Advanced and Ordinary Level students, featuring physical and hybrid classrooms with 24/7 AI tutor intelligence.",
    image: "/project5.png",
    link: "https://github.com/NadilNSK/Viduneth"
  }
];

export const skillCategories = [
  {
    id: "frontend",
    title: "Frontend Development",
    shortTitle: "Frontend",
    iconKey: "frontend",
    items: [
      { name: "HTML5", icon: "html5/html5-original.svg" },
      { name: "CSS3", icon: "css3/css3-original.svg" },
      { name: "JavaScript", icon: "javascript/javascript-original.svg" },
      { name: "React", icon: "react/react-original.svg" },
      { name: "Tailwind CSS", icon: "tailwindcss/tailwindcss-original.svg" },
      { name: "Bootstrap", icon: "bootstrap/bootstrap-original.svg" }
    ]
  },
  {
    id: "backend",
    title: "Backend Development",
    shortTitle: "Backend",
    iconKey: "backend",
    items: [
      { name: "Node.js", icon: "nodejs/nodejs-original.svg" },
      { name: "Java", icon: "java/java-original.svg" },
      { name: "C", icon: "c/c-original.svg" }
    ]
  },
  {
    id: "database",
    title: "Database Management",
    shortTitle: "Database",
    iconKey: "database",
    items: [
      { name: "MongoDB", icon: "mongodb/mongodb-original.svg" },
      { name: "MySQL", icon: "mysql/mysql-original.svg" }
    ]
  },
  {
    id: "mobile",
    title: "Mobile App Development",
    shortTitle: "Mobile",
    iconKey: "mobile",
    items: [
      { name: "Flutter", icon: "flutter/flutter-original.svg" }
    ]
  },
  {
    id: "tools",
    title: "Development Tools & API Testing",
    shortTitle: "Tools & API",
    iconKey: "tools",
    items: [
      { name: "Git", icon: "git/git-original.svg" },
      { name: "Postman", icon: "postman/postman-original.svg" }
    ]
  }
];

export const skillsData = skillCategories.flatMap(({ items }) => items);
