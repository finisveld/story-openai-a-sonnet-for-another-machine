import type { APIRoute } from 'astro';
import { chapterSheets } from '../../../lib/class-bundle';

export function getStaticPaths() {
  return chapterSheets.map(({file,source}) => ({
    params: {chapter: file.slice(file.lastIndexOf('/') + 1, -3)},
    props: {source}
  }));
}

export const GET: APIRoute = ({props}) => new Response(props.source, {
  headers: {'Content-Type':'text/javascript; charset=utf-8'}
});
