import type { SiteConfig } from '@mcptoolshop/site-theme';

const repoUrl = 'https://github.com/charter-worlds/glb-to-2p5d';
const release = repoUrl + '/releases/tag/v1.0.3';

export const config = {
  title: 'glb-to-2p5d · Orthographic sprites from GLB',
  description: 'Bake eight-view sprites from GLB, edit rigged poses and export verified sheets and sockets for Godot',
  logoBadge: 'G',
  brandName: 'glb-to-2p5d',
  repoUrl,
  handbookUrl: 'handbook/',
  packageUrl: release,
  packageLabel: 'v1.0.3',
  footerText: 'MIT · Built by <a href="https://mcp-tool-shop.github.io/">MCP Tool Shop</a>',
  hero: {
    badge: 'Offline sprite baker',
    headline: 'Keep the rig.',
    headlineAccent: 'Bake eight views.',
    description: 'Turn an animated GLB into sprite sheets. Follow the handle as the lid opens, save a pose for Sprite Motion and export the finished frames for Godot.',
    primaryCta: { href: 'poses/', label: 'Try pose review' },
    secondaryCta: { href: 'handbook/', label: 'Read the Handbook' },
  },
  sections: [
    {
      kind: 'code-cards',
      id: 'workflow',
      title: 'Try the case',
      subtitle: 'Install v1.0.3 from GitHub. Unpack the example, run these commands inside its example directory and open preview/index.html.',
      cards: [
        { title: 'Check the clip', code: 'glb-to-2p5d inspect case.glb' },
        { title: 'Keep an editable copy', code: 'glb-to-2p5d bake case.glb --plan case-plan.json --keep-rig --out editable' },
        { title: 'Inspect the handle', code: 'glb-to-2p5d review editable --out preview' },
        { title: 'Export game assets', code: 'glb-to-2p5d deliver editable --out game' },
      ],
    },
  ],
} satisfies SiteConfig;
