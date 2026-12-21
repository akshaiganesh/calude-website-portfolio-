/**
 * ALL EDITABLE CONTENT LIVES HERE.
 * Everything below is placeholder copy: swap in your own name, words, projects and links.
 * To change an image, drop a new file into /public/plates and point `plate` at it.
 * Any photo works: the halftone screen is rendered live in the browser.
 */

export type Screen = 'dot' | 'bayer' | 'line';

export const site = {
  firstName: 'Your',
  lastName: 'Name',
  roles: ['Creative Developer', 'Designer', 'Builder'],
  tagline: 'I design and build websites, tools and strange little interfaces: carefully, one dot at a time.',
  location: 'Your City',
  timezone: 'UTC', // IANA name, e.g. "Europe/Lisbon". Drives the live clock.
  email: 'hello@yourname.com',
  availability: 'Open to new projects',
  volume: 'Vol. 01',
  year: new Date().getFullYear(),
  url: 'https://yourname.com',
  description: 'Portfolio of Your Name: creative developer, designer and builder.',
};

export const nav = [
  { label: 'About', href: '#about' },
  { label: 'Work', href: '#work' },
  { label: 'Expertise', href: '#expertise' },
  { label: 'Contact', href: '#contact' },
];

export const about = {
  // Wrap a phrase in *asterisks* to set it in the italic serif.
  statement:
    'I work where *design* and *engineering* stop being separate jobs. The interesting decisions happen in the build, so I stay for all of it.',
  paragraphs: [
    'Placeholder bio. Say where you are based, what you make, and who you make it for. Two or three honest sentences are worth more than a paragraph of adjectives.',
    'Mention the kind of work you want more of. People hire you for what they can picture you doing.',
  ],
  principles: [
    {
      title: 'Start with the dot',
      body: 'Every system is built from one small decision made well. Get the smallest unit right and the whole composition holds.',
    },
    {
      title: 'Prototype in the medium',
      body: 'A layout is not finished until it moves, loads and breaks in a real browser. I design in code as early as I can.',
    },
    {
      title: 'Leave the grain in',
      body: 'Texture, imperfection and a point of view are what make work feel made by someone. I would rather be specific than smooth.',
    },
  ],
  facts: [
    { label: 'Based in', value: 'Your City' },
    { label: 'Focus', value: 'Web, identity, tools' },
    { label: 'Status', value: 'Open to new projects' },
  ],
};

export const projects: {
  title: string;
  kind: string;
  year: string;
  description: string;
  stack: string[];
  plate: string;
  alt: string;
  screen: Screen;
  pitch: number;
  angle: number;
  gain?: number; // exposure boost for darker images
  zoom?: number;
  href: string;
}[] = [
  {
    title: 'Soft Signal',
    kind: 'Brand site / Motion system',
    year: '20XX',
    description:
      'Placeholder project. Describe the problem in one line, what you made in the next, and what changed because of it in the last.',
    stack: ['Astro', 'WebGL', 'GLSL', 'Motion'],
    plate: '/plates/fabric.webp',
    alt: 'Halftone image of silk fabric twisting through the air',
    screen: 'dot',
    pitch: 7,
    angle: 45,
    href: '#contact',
  },
  {
    title: 'Vertigo Index',
    kind: 'Editorial platform',
    year: '20XX',
    description:
      'Placeholder project. A good case study names your role, the constraints, and one decision you would defend in a room.',
    stack: ['TypeScript', 'React', 'Headless CMS'],
    plate: '/plates/stair.webp',
    alt: 'Halftone image looking up through a concrete spiral staircase',
    screen: 'line',
    pitch: 6,
    angle: 0,
    href: '#contact',
  },
  {
    title: 'Held Light',
    kind: 'AI product / Interface',
    year: '20XX',
    description:
      'Placeholder project. If AI was part of the process, say where it helped and where your own judgement did the work.',
    stack: ['Python', 'LLM tooling', 'Design systems'],
    plate: '/plates/hand.webp',
    alt: 'Halftone image of a hand holding a polished sphere',
    screen: 'bayer',
    pitch: 3,
    angle: 0,
    gain: 1.7,
    zoom: 1.15,
    href: '#contact',
  },
  {
    title: 'Slow Terrain',
    kind: 'Generative identity',
    year: '20XX',
    description:
      'Placeholder project. Self-initiated work belongs here too. Show the experiments that led somewhere.',
    stack: ['Creative coding', 'Canvas', 'Print'],
    plate: '/plates/dunes.webp',
    alt: 'Halftone image of wind-shaped sand dunes',
    screen: 'dot',
    pitch: 6,
    angle: 15,
    href: '#contact',
  },
];

export const expertise = [
  {
    title: 'Frontend Development',
    summary: 'Fast, accessible, well-structured interfaces that survive real content and real users.',
    tools: ['TypeScript', 'Astro', 'React', 'CSS architecture', 'Performance', 'Accessibility'],
  },
  {
    title: 'Creative Coding',
    summary: 'Shaders, generative systems and motion that give a project its own physics.',
    tools: ['WebGL', 'GLSL', 'Canvas', 'Generative systems', 'Motion design'],
  },
  {
    title: 'UI / UX Design',
    summary: 'Identity, typography and interaction designed as one system instead of three handoffs.',
    tools: ['Art direction', 'Typography', 'Design systems', 'Prototyping', 'Figma'],
  },
  {
    title: 'AI-Assisted Development',
    summary: 'Using models as collaborators to explore more, ship sooner, and keep the taste human.',
    tools: ['Agentic workflows', 'Prompt design', 'Image generation', 'Rapid prototyping'],
  },
  {
    title: 'Your Skill Here',
    summary: 'Editable placeholder. Add another discipline, or delete this row in site.ts.',
    tools: ['Tool', 'Method', 'Practice'],
  },
];

export const socials = [
  { label: 'GitHub', href: 'https://github.com/' },
  { label: 'LinkedIn', href: 'https://www.linkedin.com/' },
  { label: 'Instagram', href: 'https://www.instagram.com/' },
  { label: 'X', href: 'https://x.com/' },
];
