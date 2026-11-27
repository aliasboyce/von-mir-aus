import { createElement } from 'react';
import type { ComponentProps } from 'react';
import { NetworkPrintView } from './NetworkPrintView';
import { svgToPngBlob } from '../../services/snapshot';
import type { NetworkBackground } from './networkBackground';

type Props = Omit<ComponentProps<typeof NetworkPrintView>, 'image' | 'background'>;

/** The net as a finished picture (PNG): exactly the drawing of the print view, optionally on the net's own background. */
export async function networkSnapshotPng(props: Props, background?: NetworkBackground): Promise<Blob | null> {
  try {
    const { renderToStaticMarkup } = await import('react-dom/server');
    const html = renderToStaticMarkup(createElement(NetworkPrintView, { ...props, background }));
    // the drawing contains nested <svg> (icons), so take everything up to the LAST closing tag
    const start = html.indexOf('<svg');
    const end = html.lastIndexOf('</svg>');
    if (start < 0 || end < start) return null;
    return await svgToPngBlob(html.slice(start, end + 6), { maxSide: 2200, background: background ? '#f6f2ea' : '#ffffff' });
  } catch {
    return null;
  }
}
