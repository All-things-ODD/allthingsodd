// One SVG per set of logos (src/lib/logo-sprite.ts), written at build.
import type { APIRoute, GetStaticPaths } from 'astro';
import { sprites } from '../../lib/logo-sprite';

export const getStaticPaths: GetStaticPaths = async () =>
  (await sprites()).map(({ file, svg }) => ({
    params: { sprite: file.replace(/\.svg$/, '') },
    props: { svg },
  }));

export const GET: APIRoute = ({ props }) =>
  new Response(props.svg as string, { headers: { 'Content-Type': 'image/svg+xml' } });
