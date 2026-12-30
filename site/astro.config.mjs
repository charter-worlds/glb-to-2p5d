// @ts-check
import { defineConfig } from 'astro/config';
import starlight from '@astrojs/starlight';
import tailwindcss from '@tailwindcss/vite';

// https://astro.build/config
export default defineConfig({
  site: 'https://charter-worlds.github.io',
  base: '/glb-to-2p5d',
  integrations: [
    starlight({
      title: 'glb-to-2p5d',
      description: 'Bake eight-view sprites from GLB, edit rigged poses and export verified sheets and sockets for Godot',
      disable404Route: true,
      logo: { src: '../docs/mark.svg', replacesTitle: false },
      favicon: '/favicon.svg',
      components: {
        Search: './src/components/Search.astro',
        MarkdownContent: './src/components/MarkdownContent.astro',
      },
      social: [
        { icon: 'github', label: 'GitHub', href: 'https://github.com/charter-worlds/glb-to-2p5d' },
      ],
      sidebar: [
        {
          label: 'Handbook',
          items: [{ autogenerate: { directory: 'handbook' } }],
        },
      ],
      customCss: ['./src/styles/starlight-custom.css'],
    }),
  ],
  vite: {
    plugins: [tailwindcss()],
  },
});
