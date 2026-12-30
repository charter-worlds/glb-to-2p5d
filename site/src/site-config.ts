import type { SiteConfig } from '@mcptoolshop/site-theme';

const repoUrl = 'https://github.com/charter-worlds/glb-to-2p5d';
const release = repoUrl + '/releases/tag/v1.0.1';

export const config = {
  title: 'glb-to-2p5d · Orthographic sprites from GLB',
  description: 'Offline orthographic sprite sheets with aligned relighting layers from self-contained GLB scenes',
  logoBadge: 'G',
  brandName: 'glb-to-2p5d',
  repoUrl,
  handbookUrl: 'handbook/',
  packageUrl: release,
  packageLabel: 'v1.0.1',
  footerText: 'MIT · Built by <a href="https://mcp-tool-shop.github.io/">MCP Tool Shop</a>',
  hero: {
    badge: 'Offline sprite baker',
    headline: 'One model.',
    headlineAccent: 'Eight directions.',
    description: 'Turn a GLB into sprite sheets for Godot and other engines. Every pose shares the same scale and pivot. Rotate the cargo case to see how the handle lines up.',
    primaryCta: { href: 'handbook/getting-started/', label: 'Bake your first sheet' },
    secondaryCta: { href: 'handbook/', label: 'Read the Handbook' },
  },
  sections: [
    {
      kind: 'code-cards',
      id: 'workflow',
      title: 'Try the case',
      subtitle: 'Install v1.0.1 from GitHub, then unpack the example and run these commands inside its example directory.',
      cards: [
        { title: 'Check the clip', code: 'glb-to-2p5d inspect case.glb' },
        { title: 'Render the eight poses', code: 'glb-to-2p5d bake case.glb --plan case-plan.json --out my-pack' },
      ],
    },
  ],
} satisfies SiteConfig;
