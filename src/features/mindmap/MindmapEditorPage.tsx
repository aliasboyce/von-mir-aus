import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type PointerEvent as RPE } from 'react';
import { PageStar } from '../../components/ui/PageStar';
import { deleteVersionsOf, saveVersion, versionsOf, type MapVersion } from './mindmapVersions';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import { AlignCenter, AlignLeft, AlignRight, Lock, LayoutTemplate, Star, Archive, BoxSelect, Camera, Check, ChevronDown, ClipboardPaste, ChevronLeft, CornerDownRight, Copy, CopyPlus, Ellipsis, MoreHorizontal, ExternalLink, FileDown, FolderTree, History, Image as ImageIcon, Layers, ListChecks, Link2, Maximize, Minus, Palette, PenLine, Play, Pause, Plus, Redo2, Scissors, Share2, SquareDashed, StickyNote, Spline, Trash2, Type, Undo2, Download, Users, Upload, ChevronUp, ChevronRight, PanelBottom, PanelLeft } from 'lucide-react';
import { createKeyValueStore } from '../../services/storage/keyValueStore';
import { useCamera } from '../../components/canvas/useCamera';
import { useSettings } from '../../state/SettingsContext';
import { useRegisterExternalModalOpen, useRegisterModalOpen } from '../../state/ModalStackContext';
import { Modal } from '../../components/ui/Modal';
import { PaperLayer } from '../scrapbook/ScrapPageView';
import { PAGE_BOUNDS, PAPERS, scrapPagesRepo, scrapStickersRepo, scrapLayoutsRepo, removePage, spreadOfPage, addPage as addScrapPage, bookById, type SavedSticker } from '../scrapbook/scrapModel';
import { goBack } from '../../services/navigation';
import { triggerPrint } from '../../services/printSupport';
import { playSound } from '../../services/sounds';
import { triggerHaptic } from '../../services/haptics';
import { shareOrCopy } from '../../services/shareOrCopy';
import { buildShareText } from '../../services/sharedLinks';
import { deliverTextFile } from '../../services/fileShare';
import { createId } from '../../services/storage/repository';
import { resizeImageFile, resizeImageKeepAlpha } from '../../services/imageResize';
import { fetchImageFile, fromAsyncClipboard, fromDataTransfer, imageUrlFromText, imageUrlsFromHtml, type ClipContent } from '../../services/clipboardImport';
import {
  BG_KINDS,
  BG_TONES,
  bgColor,
  bgCss,
  bgIsDark,
  edgeGeometry,
  encodeMap,
  ensureZ,
  eraseStroke,
  groupCentres as groupCentresOf,
  HEX_TONE,
  layoutNode,
  mapBounds,
  mindmapRepo,
  mixHex,
  moveLayers,
  newEdge,
  newMap,
  newNode,
  penWidth,
  simplifyPts,
  strokeNode,
  strokePath,
  toPayload,
  isBlock,
  fontW,
  type LayerMove,
  type MMEdge,
  type MMNode,
  type MindMap,
} from './mindmapModel';
import { doodleOf } from './doodles';
import { BackgroundPattern, EdgeLabel, EdgeView, MapItems, NodeView, SceneDefs, SceneProvider, orderedItems, useMapLookup, useSceneUid } from './MindmapScene';
import { QuickSheet } from './MindmapQuick';
import { EdgeStyleSheet, NodeStyleSheet, tabsFor, type StyleActions, type StyleTab } from './MindmapPanels';
import { MindmapAddSheet } from './MindmapAddSheet';
import { MindmapBlockEditor } from './MindmapBlockEditor';
import { LayersPanel, MemoWindow, SlipsOnMap, reorderZ } from './MindmapSidePanels';
import { VersionsModal } from './MindmapVersions';
import { MapColorsContext, MapPhotosContext } from './MindmapColor';
import { colorsOfMap } from './mindmapPalettes';
import { dragEdgeHandle } from './mindmapRoutes';
import { todoLayout } from './mindmapBlocks';
import { refreshSnaps, routeOfRef } from './appRefs';
import { DoodlePickerModal, MapPickModal, NameModal, PenBar, type PenState } from './MindmapTools';
import { MindmapPrintView } from './MindmapPrintView';
import { mindmapPrintImages, mindmapSnapshotPng } from './mindmapSnapshot';
import { deliverPdf, safeFilename } from '../../services/pdf/pdfShare';
import { buildScrapPdf, scrapPagePng } from '../scrapbook/scrapPdf';
import { deliverImage, stamp } from '../../services/snapshot';
import { mindmapTexts } from './mindmapTexts';
import { fmt, xt } from './mindmapExtraTexts';
import { clipText, copyOf, getClip, instantiate, mapPartsFor, rotateNodes, scaleNodes, selectionBounds, setClip, withGroupMates } from './mindmapOps';

/** Werkzeug-Menü: unten oder an der Seite – und ein- oder ausgeklappt. Wird gemerkt. */
const barPosStore = createKeyValueStore<'bottom' | 'side'>('mindmap-bar-pos', 'bottom');
const barOpenStore = createKeyValueStore<boolean>('mindmap-bar-open', true);

const NODE_COLORS = ['#6aa08a', '#4a8f9e', '#e8a83d', '#e07a5f', '#9a7bc4', '#d9778a', '#7a9e4a'];
/** shapes that may be swapped for another shape (not drawings, photos, doodles, cards) */
const NO_RESHAPE = new Set(['draw', 'doodle', 'image', 'maplink', 'todo', 'table', 'proscons', 'appcard']);
/** the parts of the look that a new element can take over from another one */
const STYLE_KEYS = ['color', 'look', 'size', 'font', 'bold', 'italic', 'fc', 'bc', 'tc', 'nofill', 'fop', 'op', 'round', 'border', 'sw'] as const;
const inheritStore = createKeyValueStore<boolean>('mindmap-inherit', true);
type Sel = { kind: 'node' | 'edge'; id: string } | null;
type Tool = 'select' | 'connect' | 'multi' | 'draw';
interface Snap {
  title: string;
  bg: MindMap['bg'];
  nodes: MMNode[];
  edges: MMEdge[];
}
const snapOf = (m: MindMap): Snap => ({ title: m.title, bg: m.bg, nodes: m.nodes, edges: m.edges });
const rotPt = (n: { x: number; y: number; rot?: number }, lx: number, ly: number) => {
  const r = ((n.rot ?? 0) * Math.PI) / 180;
  return { x: n.x + lx * Math.cos(r) - ly * Math.sin(r), y: n.y + lx * Math.sin(r) + ly * Math.cos(r) };
};
const hasText = (n: MMNode) => n.shape !== 'draw' && !isBlock(n) && (n.shape !== 'doodle' || !!doodleOf(n.doodle).text);

export function MindmapEditorPage({ pageMode = false }: { pageMode?: boolean }) {
  const { id } = useParams();
  const T0 = mindmapTexts(useSettings().settings.language);
  const initial = useMemo(() => (id ? (pageMode ? scrapPagesRepo : mindmapRepo).getById(id) : undefined), [id, pageMode]);
  const navigate = useNavigate();
  if (!initial) {
    return (
      <div className="px-5 py-10 text-center">
        <p className="text-[15px] text-[var(--color-text-muted)] mb-4">{T0.notFound}</p>
        <button type="button" className="text-[var(--color-primary)] underline" onClick={() => navigate(pageMode ? '/scrapbook' : '/entdecken/mindmap', { replace: true })}>{pageMode ? 'Zum Regal' : T0.toList}</button>
      </div>
    );
  }
  return <Editor key={initial.id} initial={initial} pageMode={pageMode} />;
}

function Editor({ initial, pageMode }: { initial: MindMap; pageMode: boolean }) {
  const { settings } = useSettings();
  const lang = settings.language === 'en' ? 'en' : 'de';
  const T = mindmapTexts(lang);
  const X = xt(lang);
  const navigate = useNavigate();
  /** opened from a diary entry → one tap leads back to exactly that entry */
  const fromDiary = (useLocation().state as { fromDiary?: string } | null)?.fromDiary;
  const backToDiary = () => navigate(`/sicherheit/tagebuch?entry=${fromDiary}`, { replace: true });
  /** Scrapbook-Seite: Speicher der Seiten + zurück ins aufgeschlagene Buch (auf die Doppelseite dieser Seite) */
  const repo = pageMode ? scrapPagesRepo : mindmapRepo;
  const backToBook = () => {
    const b = bookById(initial.bookId);
    const idx = b ? b.pageIds.indexOf(initial.id) : -1;
    navigate(b ? `/scrapbook/${b.id}?s=${idx >= 0 ? spreadOfPage(idx) : 0}` : '/scrapbook', { replace: true });
  };
  const leave = () => { if (pageMode) backToBook(); else if (fromDiary) backToDiary(); else goBack(navigate, '/entdecken/mindmap'); };
  useRegisterModalOpen(true);
  useRegisterExternalModalOpen(true);

  const [map, setMap] = useState<MindMap>(initial);
  const mapRef = useRef(map);
  mapRef.current = map;
  const hist = useRef<{ past: Snap[]; future: Snap[]; lastKey: string; lastAt: number }>({ past: [], future: [], lastKey: '', lastAt: 0 });
  const [, bump] = useState(0);
  const saveTimer = useRef<number | undefined>(undefined);
  /** set when this map was deleted or archived: nothing may be written back any more */
  const goneRef = useRef(false);
  const [sel, setSel] = useState<Sel>(null);
  /** further selected nodes besides the main one */
  const [extra, setExtra] = useState<string[]>([]);
  const [tool, setTool] = useState<Tool>('select');
  const toolRef = useRef<Tool>('select');
  toolRef.current = tool;
  const [pen, setPen] = useState<PenState>({ kind: 'pen', color: '#26231f', sw: 4, erase: false, whole: false, alpha: 1, behind: false });
  const penRef = useRef(pen);
  penRef.current = pen;
  const [connectFrom, setConnectFrom] = useState<string | null>(null);
  const [styleOpen, setStyleOpen] = useState(false);
  const [quickOpen, setQuickOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const [tab, setTab] = useState<StyleTab>('shape');
  const [textEdit, setTextEdit] = useState<Sel>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [barPos, setBarPosState] = useState<'bottom' | 'side'>(() => barPosStore.get() ?? 'bottom');
  const [barOpen, setBarOpenState] = useState<boolean>(() => barOpenStore.get() !== false);
  const setBarPos = (v: 'bottom' | 'side') => { setBarPosState(v); barPosStore.set(v); };
  const setBarOpen = (v: boolean) => { setBarOpenState(v); barOpenStore.set(v); };
  const [bgOpen, setBgOpen] = useState(false);
  const [insertOpen, setInsertOpen] = useState(false);
  /** where the next new element goes: next to a parent (connected) and/or at a spot */
  const [addCtx, setAddCtx] = useState<{ parent?: string; at?: { x: number; y: number } } | null>(null);
  // "Unterknoten immer automatisch dieselbe Farbe und Form, bis man etwas anderes einstellt": on by default, remembered
  const [copyStyle, setCopyStyleRaw] = useState(() => inheritStore.get());
  const setCopyStyle = (v: boolean) => { inheritStore.set(v); setCopyStyleRaw(v); };
  const [blockEdit, setBlockEdit] = useState<string | null>(null);
  const [layersOpen, setLayersOpen] = useState(false);
  const [versionsOpen, setVersionsOpen] = useState(false);
  const [doodleOpen, setDoodleOpen] = useState(false);
  const [mapPickOpen, setMapPickOpen] = useState(false);
  const [subOpen, setSubOpen] = useState(false);
  const [newMapOpen, setNewMapOpen] = useState(false);
  const [newMapRemove, setNewMapRemove] = useState(false);
  const [newMapSub, setNewMapSub] = useState(true);
  const [pasteChoice, setPasteChoice] = useState<string | null>(null);
  const [animOn, setAnimOn] = useState(true);
  const photoInput = useRef<HTMLInputElement>(null);
  const bgPhotoInput = useRef<HTMLInputElement>(null);
  const [printing, setPrinting] = useState(false);
  const [toast, setToast] = useState('');
  const [popIds, setPopIds] = useState<Set<string>>(new Set());
  const [sparks, setSparks] = useState<{ id: number; x: number; y: number }[]>([]);
  const containerRef = useRef<HTMLDivElement>(null);
  const [box, setBox] = useState({ w: 0, h: 0 });
  const uid = useSceneUid();
  const resolveMap = useMapLookup();

  // --- drag state (live positions while something is moved / scaled / rotated) ---
  const [dragPos, setDragPos] = useState<Record<string, { x: number; y: number }>>({});
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [linkDrag, setLinkDrag] = useState<{ from: string; x: number; y: number } | null>(null);
  const [bendDrag, setBendDrag] = useState<{ id: string; bend: number; amp?: number } | null>(null);
  const [resizeDrag, setResizeDrag] = useState<{ id: string; fw: number; fh: number } | null>(null);
  const [scaleDrag, setScaleDrag] = useState<{ id: string; sc: number } | null>(null);
  const [sideDrag, setSideDrag] = useState<{ id: string; patch: Partial<MMNode> } | null>(null);
  const [rotDrag, setRotDrag] = useState<{ id: string; rot: number } | null>(null);
  const [liveStroke, setLiveStroke] = useState<number[] | null>(null);
  const [eraserAt, setEraserAt] = useState<{ x: number; y: number; r: number } | null>(null);
  const [marquee, setMarquee] = useState<{ x0: number; y0: number; x1: number; y1: number } | null>(null);
  const lastBgTap = useRef({ t: 0, x: 0, y: 0 });
  const lastNodeTap = useRef({ t: 0, id: '' });

  useLayoutEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const measure = () => setBox({ w: el.clientWidth, h: el.clientHeight });
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const clearSelection = () => {
    setSel(null);
    setExtra([]);
  };

  const onBgTap = useCallback(
    (cx: number, cy: number) => {
      const now = performance.now();
      const last = lastBgTap.current;
      const dbl = now - last.t < 380 && Math.hypot(cx - last.x, cy - last.y) < 30;
      lastBgTap.current = { t: now, x: cx, y: cy };
      setMenuOpen(false);
      if (dbl) {
        const p = camRef.current!.toWorld(cx, cy);
        openAdd({ at: { x: p.x, y: p.y } });
        return;
      }
      clearSelection();
      setTextEdit(null);
      setStyleOpen(false);
      setTool('select');
      setConnectFrom(null);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );
  const claimFn = useRef<((e: { clientX: number; clientY: number; shiftKey: boolean }) => import('../../components/canvas/useCamera').ClaimHandlers | null) | null>(null);
  const cam = useCamera(containerRef, { enabled: true, minScale: 0.12, maxScale: 8, initial: initial.view ?? { scale: 1, tx: 0, ty: 0 }, onBackgroundTap: onBgTap, claim: (e) => claimFn.current?.(e) ?? null });
  const camRef = useRef(cam);
  camRef.current = cam;
  const camStarted = useRef(false);
  useEffect(() => {
    if (camStarted.current || !box.w) return;
    camStarted.current = true;
    if (pageMode) { cam.fit(PAGE_BOUNDS, 18); return; }
    if (initial.view) return;
    if (initial.nodes.length) cam.fit(mapBounds(initial), 56);
    else cam.setView({ scale: 1, tx: box.w / 2, ty: box.h / 2 - 40 });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [box.w]);

  // ---- mit zwei Fingern rauszoomen = zurück (Scrapbook-Seite → Buch, Mindmap aus dem Tagebuch → Eintrag) ----
  const outRef = useRef<{ start: number } | null>(null);
  useEffect(() => {
    if (!(pageMode || fromDiary) || !box.w) return;
    const b = pageMode ? PAGE_BOUNDS : mapBounds(mapRef.current);
    const fit = Math.min((box.w - 56) / Math.max(1, b.maxX - b.minX), (box.h - 56) / Math.max(1, b.maxY - b.minY));
    const limit = Math.max(fit * 0.58, 0.14);
    if (cam.gesturing) {
      if (!outRef.current) outRef.current = { start: cam.view.scale };
      return;
    }
    const g = outRef.current;
    outRef.current = null;
    if (g && g.start >= limit * 1.02 && cam.view.scale < limit) {
      flush();
      leave();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cam.gesturing]);

  // ---- persistence ----
  const flush = useCallback(() => {
    window.clearTimeout(saveTimer.current);
    const m = mapRef.current;
    if (goneRef.current) return;
    repo.save({ ...m, updatedAt: new Date().toISOString(), view: camRef.current?.view });
  }, [repo]);
  const scheduleSave = useCallback(() => {
    window.clearTimeout(saveTimer.current);
    saveTimer.current = window.setTimeout(flush, 350);
  }, [flush]);
  useEffect(() => () => flush(), [flush]);

  // ---- earlier states ----
  /** versions never carry the background photo (it would fill the storage) */
  const versionMap = (m: MindMap): MindMap => ({ ...m, bg: { kind: m.bg.kind, tone: m.bg.tone } });
  const openedJson = useRef(JSON.stringify({ n: initial.nodes, e: initial.edges, b: initial.bg.tone + initial.bg.kind, t: initial.title }));
  useEffect(() => {
    // a map that has no earlier state yet: keep how it was when opened, so there is something to go back to
    if (initial.nodes.length && !versionsOf(initial.id).length) saveVersion(versionMap(initial), '', 'auto');
    // cards from the app show their current state
    const fresh = refreshSnaps(mapRef.current.nodes, lang);
    if (fresh) quiet((m) => ({ ...m, nodes: fresh }));
    return () => {
      if (goneRef.current) return;
      const m = mapRef.current;
      const now = JSON.stringify({ n: m.nodes, e: m.edges, b: m.bg.tone + m.bg.kind, t: m.title });
      if (now !== openedJson.current && now.length < 400_000) saveVersion(versionMap(m), '', 'auto');
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    // keep the last camera position too (cheap): save once the user stops moving
    scheduleSave();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cam.view.scale, Math.round(cam.view.tx / 20), Math.round(cam.view.ty / 20)]);

  // ---- changes with history ----
  const commit = useCallback(
    (fn: (m: MindMap) => MindMap, key = '') => {
      const prev = mapRef.current;
      const h = hist.current;
      const now = Date.now();
      if (!(key && h.lastKey === key && now - h.lastAt < 1200)) {
        h.past.push(snapOf(prev));
        if (h.past.length > 80) h.past.shift();
      }
      h.lastKey = key;
      h.lastAt = now;
      h.future = [];
      const made = fn(prev);
      const next = made.nodes === prev.nodes ? made : { ...made, nodes: ensureZ(made.nodes) };
      mapRef.current = next;
      setMap(next);
      scheduleSave();
      bump((n) => n + 1);
    },
    [scheduleSave],
  );
  /** a change that is part of a gesture which already made its history entry (eraser) */
  const quiet = useCallback(
    (fn: (m: MindMap) => MindMap) => {
      const next = fn(mapRef.current);
      mapRef.current = next;
      setMap(next);
      scheduleSave();
    },
    [scheduleSave],
  );
  const applySnap = (s: Snap) => {
    const next = { ...mapRef.current, ...s };
    mapRef.current = next;
    setMap(next);
    const ids = new Set(s.nodes.map((n) => n.id));
    setSel((cur) => (cur && (cur.kind === 'node' ? ids.has(cur.id) : s.edges.some((e) => e.id === cur.id)) ? cur : null));
    setExtra((ex) => ex.filter((i) => ids.has(i)));
    setTextEdit(null);
    scheduleSave();
    bump((n) => n + 1);
  };
  const undo = () => {
    const h = hist.current;
    const s = h.past.pop();
    if (!s) return;
    h.future.push(snapOf(mapRef.current));
    h.lastKey = '';
    applySnap(s);
  };
  const redo = () => {
    const h = hist.current;
    const s = h.future.pop();
    if (!s) return;
    h.past.push(snapOf(mapRef.current));
    h.lastKey = '';
    applySnap(s);
  };

  const byId = useMemo(() => new Map(map.nodes.map((n) => [n.id, n])), [map.nodes]);
  const bgc = bgColor(map.bg.tone);
  const dark = bgIsDark(map.bg.tone);
  const selNode = sel?.kind === 'node' ? byId.get(sel.id) : undefined;
  const selEdge = sel?.kind === 'edge' ? map.edges.find((e) => e.id === sel.id) : undefined;
  const selIds = useMemo(() => (selNode ? [selNode.id, ...extra.filter((i) => i !== selNode.id && byId.has(i))] : []), [selNode, extra, byId]);
  const selSet = useMemo(() => new Set(selIds), [selIds]);
  const count = selIds.length;
  const multiSel = count > 1;
  const clipNow = getClip();

  const say = (msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast((t) => (t === msg ? '' : t)), 2600);
  };
  const feedback = (kind: 'select' | 'settle' | 'close') => {
    playSound(pageMode && kind === 'select' ? 'stick' : kind, settings);
    triggerHaptic(kind === 'close' ? 'tap' : kind, settings);
  };
  const spark = (x: number, y: number) => {
    const sid = Date.now() + Math.random();
    setSparks((s) => [...s, { id: sid, x, y }]);
    window.setTimeout(() => setSparks((s) => s.filter((p) => p.id !== sid)), 800);
  };
  const markPop = (nid: string) => {
    setPopIds((s) => new Set(s).add(nid));
    window.setTimeout(() => setPopIds((s) => { const n = new Set(s); n.delete(nid); return n; }), 900);
  };

  /** pick one or several nodes (grouped pieces always come along) */
  function selectNodes(ids: string[], keepStyle = false) {
    const all = withGroupMates(mapRef.current.nodes, ids);
    if (!all.length) {
      clearSelection();
      return;
    }
    setSel({ kind: 'node', id: all[0] });
    setExtra(all.slice(1));
    setTextEdit(null);
    if (!keepStyle) setStyleOpen(false);
  }

  /** node + everything that continues from it — connections come along on their own */
  function selectBelow(rootId: string) {
    const ids = new Set<string>([rootId]);
    const queue = [rootId];
    while (queue.length) {
      const cur = queue.shift()!;
      for (const e of mapRef.current.edges) if (e.from === cur && !ids.has(e.to)) { ids.add(e.to); queue.push(e.to); }
    }
    selectNodes([rootId, ...[...ids].filter((i) => i !== rootId)], true);
    feedback('settle');
  }

  // ---- actions ----
  function addNodeAt(x: number, y: number, patch: Partial<MMNode> = {}, select = true) {
    const cnt = mapRef.current.nodes.length;
    const n = newNode({ x, y, color: NODE_COLORS[cnt % NODE_COLORS.length], ...patch });
    commit((m) => ({ ...m, nodes: [...m.nodes, n] }));
    markPop(n.id);
    spark(x, y);
    feedback('select');
    if (select) {
      setSel({ kind: 'node', id: n.id });
      setExtra([]);
      setTextEdit({ kind: 'node', id: n.id });
      setStyleOpen(false);
    }
    return n;
  }
  /** the middle of what is on screen right now (a little above the bottom bar) */
  function viewMid() {
    const rect = containerRef.current?.getBoundingClientRect();
    return camRef.current!.toWorld((rect?.left ?? 0) + box.w / 2, (rect?.top ?? 0) + box.h / 2 - 60);
  }
  /** a free place near the middle of the screen, so a new element does not land on top of another one */
  function freeSpot(n: MMNode): { x: number; y: number } {
    const base = viewMid();
    if (n.shape === 'frame') return { x: Math.round(base.x), y: Math.round(base.y) };
    const l = layoutNode(n);
    const others = mapRef.current.nodes.filter((o) => o.shape !== 'frame' && o.shape !== 'draw').map((o) => ({ o, l: layoutNode(o) }));
    const clash = (x: number, y: number) => others.some(({ o, l: ol }) => Math.abs(o.x - x) < (ol.w + l.w) / 2 + 16 && Math.abs(o.y - y) < (ol.h + l.h) / 2 + 16);
    if (!clash(base.x, base.y)) return { x: Math.round(base.x), y: Math.round(base.y) };
    const step = Math.max(70, Math.min(l.w, 200) * 0.6);
    const cands: { x: number; y: number; d: number }[] = [];
    for (let r = 1; r <= 8; r++) for (let k = 0; k < 8 * r; k++) {
      const a = (k / (8 * r)) * Math.PI * 2;
      const x = base.x + Math.cos(a) * r * step * 1.15;
      const y = base.y + Math.sin(a) * r * step * 0.8;
      cands.push({ x, y, d: Math.hypot(x - base.x, (y - base.y) * 1.2) });
    }
    cands.sort((a, b) => a.d - b.d);
    const hit = cands.find((c) => !clash(c.x, c.y));
    return hit ? { x: Math.round(hit.x), y: Math.round(hit.y) } : { x: Math.round(base.x), y: Math.round(base.y) };
  }
  function viewCentre() {
    const p = viewMid();
    const c = mapRef.current.nodes.length;
    if (!c) return { x: Math.round(p.x), y: Math.round(p.y) };
    return { x: Math.round(p.x + ((c % 5) - 2) * 36), y: Math.round(p.y + ((c % 4) - 1.5) * 36) };
  }
  /** open the "what do you want to add?" sheet (optionally for a child of an element, or at a spot) */
  function openAdd(ctx: { parent?: string; at?: { x: number; y: number } } | null = null) {
    setAddCtx(ctx);
    setMenuOpen(false);
    setStyleOpen(false);
    setLayersOpen(false);
    setInsertOpen(true);
  }
  /**
   * Put a new element on the map. The kind of element was chosen first; nothing is taken over from
   * what was set before – unless "take the look of …" was ticked for a child.
   */
  function place(patch: Partial<MMNode>, opts: { edit?: 'text' | 'content' } = {}) {
    const ctx = addCtx;
    setAddCtx(null);
    setInsertOpen(false);
    const parent = ctx?.parent ? mapRef.current.nodes.find((n) => n.id === ctx.parent) : undefined;
    const cnt = mapRef.current.nodes.length;
    const probe = newNode({ x: 0, y: 0, ...patch });
    const spot = ctx?.at ?? (parent ? childSpot(parent) : freeSpot(probe));
    const copy: Partial<MMNode> = {};
    if (parent && copyStyle && patch.shape !== 'appcard' && patch.shape !== 'sticker') {
      // the look of the last sibling wins (so a child you styled differently carries on for the next ones);
      // the first child takes the look of its parent
      const sibs = mapRef.current.edges.filter((e) => e.from === parent.id).map((e) => mapRef.current.nodes.find((x) => x.id === e.to)).filter((x): x is MMNode => !!x && !NO_RESHAPE.has(x.shape) && !['frame', 'note', 'sticker'].includes(x.shape));
      const src = sibs[sibs.length - 1] ?? parent;
      for (const k of STYLE_KEYS) if (src[k] !== undefined) (copy as Record<string, unknown>)[k] = src[k];
      for (const k of ['tfree', 'tsz'] as const) if (src[k] !== undefined) (copy as Record<string, unknown>)[k] = src[k];
      // a plain new element also takes over the shape (unless a special kind of element was chosen)
      if (patch.shape === 'rect' && !NO_RESHAPE.has(src.shape) && !['frame', 'note', 'sticker'].includes(src.shape)) {
        copy.shape = src.shape;
        if (src.round !== undefined) copy.round = src.round;
      }
    }
    const n = newNode({ color: NODE_COLORS[cnt % NODE_COLORS.length], ...patch, ...copy, x: Math.round(spot.x), y: Math.round(spot.y) });
    const edge = parent ? newEdge(parent.id, n.id, { color: NEUTRAL.has(parent.shape) ? '#8a8478' : parent.color, width: 2 }) : null;
    commit((m) => ({ ...m, nodes: [...m.nodes, n], edges: edge ? [...m.edges, edge] : m.edges }));
    markPop(n.id);
    spark(n.x, n.y);
    feedback('select');
    setSel({ kind: 'node', id: n.id });
    setExtra([]);
    setStyleOpen(false);
    setTextEdit(opts.edit === 'text' ? { kind: 'node', id: n.id } : null);
    if (opts.edit === 'content') setBlockEdit(n.id);
    return n;
  }
  const addNode = () => place({ shape: 'rect', round: false }, { edit: 'text' });
  const addNote = () => place({ shape: 'note', color: '#e8a83d', look: 'soft', round: false }, { edit: 'text' });
  const addFrame = () => place({ shape: 'frame', color: '#4a8f9e', fw: 340, fh: 240, round: false });
  /** free text: no box, no shape */
  const addFreeText = () => place({ shape: 'plain', look: 'soft', size: 3 }, { edit: 'text' });
  function addDoodle(id: string) {
    const d = doodleOf(id);
    place({ shape: 'doodle', doodle: id, look: d.text ? 'soft' : 'outline', size: 2 }, d.text ? { edit: 'text' } : {});
    setDoodleOpen(false);
  }
  function addMapLink(target: MindMap, at?: { x: number; y: number }) {
    const p = at ?? viewCentre();
    const n = addNodeAt(p.x, p.y, { shape: 'maplink', mapId: target.id, text: target.title || '', fw: 320, fh: 220, color: '#4a8f9e' }, false);
    setSel({ kind: 'node', id: n.id });
    setExtra([]);
    return n;
  }

  /** photos: resized small, kept inside the map (so print and "as file" include them) */
  async function addPhotos(files: File[]): Promise<number> {
    let added = 0;
    for (const f of files.slice(0, 8)) {
      if (!f.type.startsWith('image/')) continue;
      try {
        const { url, transparent } = await resizeImageKeepAlpha(f, 720, 0.78);
        const ar = await new Promise<number>((resolve) => {
          const im = new window.Image();
          im.onload = () => resolve(im.naturalWidth / Math.max(1, im.naturalHeight));
          im.onerror = () => resolve(1);
          im.src = url;
        });
        const p = viewCentre();
        addNodeAt(p.x + added * 30, p.y + added * 30, { shape: 'image', img: url, ar, size: 2, color: '#ffffff', look: transparent ? 'outline' : 'solid', imgStyle: 'plain', ...(transparent ? { border: 'none' as const } : {}) }, false);
        added += 1;
      } catch {
        // skip unreadable file
      }
    }
    if (added) say(T.photoAdded);
    else say(T.photoFail);
    return added;
  }
  function addPastedText(text: string, perLine: boolean) {
    const clean = text.replace(/\r/g, '').trim();
    if (!clean) return;
    const lines = clean.split('\n').map((l) => l.trim()).filter(Boolean);
    const p = viewCentre();
    if (perLine && lines.length > 1) {
      lines.slice(0, 24).forEach((l, i) => addNodeAt(p.x + ((i % 3) - 1) * 210, p.y + Math.floor(i / 3) * 90, { text: l.slice(0, 160), shape: 'rounded' }, false));
    } else {
      addNodeAt(p.x, p.y, { text: clean.slice(0, 600), shape: 'note', color: '#e8a83d', look: 'soft', size: clean.length > 140 ? 3 : 2 }, false);
    }
  }
  function handlePasted(text: string) {
    const lines = text.split('\n').map((l) => l.trim()).filter(Boolean);
    if (lines.length > 1 && lines.length <= 24 && lines.every((l) => l.length <= 160)) setPasteChoice(text);
    else addPastedText(text, false);
  }

  // ---- copy / cut / paste / duplicate ----
  function copySelected(): number {
    if (!selIds.length) return 0;
    const part = copyOf(mapRef.current, selIds);
    const text = clipText(part.nodes) || '[von mir aus – Mindmap]';
    setClip({ ...part, text });
    try {
      void navigator.clipboard?.writeText(text);
    } catch {
      // the in-app clipboard is enough
    }
    return part.nodes.length;
  }
  function doCopy() {
    const n = copySelected();
    if (n) say(fmt(X.copied, { n }));
  }
  function doCut() {
    const n = copySelected();
    if (!n) return;
    removeSelected(true);
    say(fmt(X.cutDone, { n }));
  }
  function pasteClip(at?: { x: number; y: number }) {
    const c = getClip();
    if (!c || !c.nodes.length) {
      say(X.clipEmpty);
      return;
    }
    const b = selectionBounds(c.nodes);
    const centre = at ?? viewCentre();
    const inst = instantiate(c, { dx: centre.x - (b.minX + b.maxX) / 2, dy: centre.y - (b.minY + b.maxY) / 2 });
    commit((m) => ({ ...m, nodes: [...m.nodes, ...inst.nodes], edges: [...m.edges, ...inst.edges] }));
    inst.nodes.forEach((n) => markPop(n.id));
    spark(centre.x, centre.y);
    setSel({ kind: 'node', id: inst.nodes[0].id });
    setExtra(inst.nodes.slice(1).map((n) => n.id));
    setInsertOpen(false);
    feedback('select');
    say(fmt(X.pasted, { n: inst.nodes.length }));
  }
  /** Scrapbook: Auswahl als „Sticker“ merken (mit Foto, Text, Tesa … zusammen) und später wieder einfügen */
  const [myStickers, setMyStickers] = useState<SavedSticker[]>(() => (pageMode ? scrapStickersRepo.getAll() : []));
  function saveAsSticker() {
    if (!selIds.length) return;
    const part = copyOf(mapRef.current, selIds);
    const b = selectionBounds(part.nodes);
    const cx = (b.minX + b.maxX) / 2;
    const cy = (b.minY + b.maxY) / 2;
    const first = part.nodes.find((n) => n.text.trim());
    const name = (first?.text.trim().split('\n')[0].slice(0, 28)) || (lang === 'en' ? `Sticker ${myStickers.length + 1}` : `Sticker ${myStickers.length + 1}`);
    const st: SavedSticker = { id: createId('scs'), name, nodes: part.nodes.map((n) => ({ ...n, x: Math.round(n.x - cx), y: Math.round(n.y - cy), grp: n.grp })), w: b.maxX - b.minX, h: b.maxY - b.minY, createdAt: new Date().toISOString() };
    scrapStickersRepo.save(st);
    setMyStickers(scrapStickersRepo.getAll());
    feedback('select');
    say(lang === 'en' ? 'Kept – you find it under Add → Scrapbook → My stickers.' : 'Gemerkt – du findest ihn unter Hinzufügen → Scrapbook → Meine Sticker.');
  }
  function insertSticker(st: SavedSticker) {
    const centre = viewCentre();
    const inst = instantiate({ nodes: st.nodes, edges: [] }, { dx: centre.x, dy: centre.y });
    commit((m) => ({ ...m, nodes: [...m.nodes, ...inst.nodes] }));
    inst.nodes.forEach((n) => markPop(n.id));
    spark(centre.x, centre.y);
    setSel({ kind: 'node', id: inst.nodes[0].id });
    setExtra(inst.nodes.slice(1).map((n) => n.id));
    setInsertOpen(false);
    feedback('select');
  }
  /** Scrapbook: diese Seite als Layout (Vorlage) merken – ohne die Fotos, damit sie wiederverwendbar ist */
  function saveAsLayout() {
    const m = mapRef.current;
    const keep = m.nodes.filter((n) => !(n.shape === 'image' && n.img));
    scrapLayoutsRepo.save({ id: createId('scl'), name: m.title || (lang === 'en' ? 'My layout' : 'Mein Layout'), nodes: JSON.parse(JSON.stringify(keep)), bg: { kind: m.bg.kind, tone: m.bg.tone, aged: m.bg.aged }, createdAt: new Date().toISOString() });
    say(lang === 'en' ? 'Layout kept (without the photos). Choose it when you add a new page.' : 'Layout gemerkt (ohne die Fotos). Du kannst es beim Anlegen einer neuen Seite wählen.');
  }
  function duplicateSelected() {
    if (!selIds.length) return;
    const part = copyOf(mapRef.current, selIds);
    const inst = instantiate(part, { dx: 44, dy: 44 });
    commit((m) => ({ ...m, nodes: [...m.nodes, ...inst.nodes], edges: [...m.edges, ...inst.edges] }));
    inst.nodes.forEach((n) => markPop(n.id));
    setSel({ kind: 'node', id: inst.nodes[0].id });
    setExtra(inst.nodes.slice(1).map((n) => n.id));
    feedback('select');
    if (inst.nodes.length > 1) say(fmt(X.duplicated, { n: inst.nodes.length }));
  }
  /** one place for everything that is pasted: pictures (file, web page piece or picture link), stickers, text */
  const [pasting, setPasting] = useState(false);
  async function importClip(c: ClipContent): Promise<boolean> {
    if (c.files.length) {
      setInsertOpen(false);
      await addPhotos(c.files);
      return true;
    }
    const urls = imageUrlsFromHtml(c.html);
    const single = imageUrlFromText(c.text);
    if (single && !urls.includes(single)) urls.push(single);
    if (urls.length) {
      setPasting(true);
      const got: File[] = [];
      for (const u of urls.slice(0, 4)) {
        const f = await fetchImageFile(u);
        if (f) got.push(f);
      }
      setPasting(false);
      if (got.length) {
        setInsertOpen(false);
        await addPhotos(got);
        return true;
      }
      // the other site does not let the app load the picture: keep the link as a note, and say how to do it instead
      say(X.clipImageFail);
      const textOnly = c.text.trim() || urls[0];
      if (textOnly && !/^data:/i.test(textOnly)) {
        const p = viewCentre();
        addNodeAt(p.x, p.y, { text: `${X.clipLinkNote}\n${textOnly}`.slice(0, 600), shape: 'note', color: '#e8a83d', look: 'soft', size: 3 }, false);
        setInsertOpen(false);
      }
      return false;
    }
    if (c.text.trim()) {
      setInsertOpen(false);
      handlePasted(c.text);
      return true;
    }
    say(X.clipNothing);
    return false;
  }
  // paste on the canvas (Ctrl+V, long-press → Paste): copied elements, text becomes a note, pictures become photos
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      if (e.target instanceof Element && e.target.closest('input,textarea')) return;
      const content = fromDataTransfer(e.clipboardData);
      const clip = getClip();
      if (!content.files.length && !imageUrlsFromHtml(content.html).length && clip && (!content.text.trim() || content.text === clip.text)) {
        e.preventDefault();
        pasteClip();
        return;
      }
      if (content.files.length || content.html || content.text.trim()) {
        e.preventDefault();
        void importClip(content);
      }
    };
    document.addEventListener('paste', onPaste);
    return () => document.removeEventListener('paste', onPaste);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [box.w, box.h]);
  async function pasteFromClipboard() {
    const c = await fromAsyncClipboard();
    if (c) {
      await importClip(c);
      return;
    }
    // the browser does not allow reading pictures here: plain text may still work, otherwise point to the long-press field
    try {
      const text = await navigator.clipboard.readText();
      if (text.trim()) {
        await importClip({ files: [], html: '', text });
        return;
      }
      say(T.pasteEmpty);
    } catch {
      say(T.pasteDenied);
    }
  }

  function childSpot(parent: MMNode): { x: number; y: number } {
    const lp = layoutNode(parent);
    const incoming = mapRef.current.edges.find((e) => e.to === parent.id);
    const from = incoming ? byId.get(incoming.from) : undefined;
    const base = from ? Math.atan2(parent.y - from.y, parent.x - from.x) : 0;
    const boxes = mapRef.current.nodes.filter((n) => n.shape !== 'frame' && n.shape !== 'draw').map((n) => ({ n, l: layoutNode(n) }));
    for (const deg of [0, 38, -38, 76, -76, 114, -114, 152, -152, 180]) {
      const a = base + (deg * Math.PI) / 180;
      const dist = lp.w / 2 + 150;
      const x = parent.x + Math.cos(a) * dist;
      const y = parent.y + Math.sin(a) * dist;
      const clash = boxes.some(({ n, l }) => Math.abs(n.x - x) < l.w / 2 + 90 && Math.abs(n.y - y) < l.h / 2 + 40);
      if (!clash) return { x, y };
    }
    return { x: parent.x + lp.w / 2 + 150, y: parent.y + 90 };
  }
  const NEUTRAL = new Set(['frame', 'image', 'sticker', 'draw', 'doodle', 'maplink', 'todo', 'table', 'proscons', 'appcard']);
  /** a new element next to this one, connected to it – first the kind is chosen */
  function addChild(parent: MMNode, at?: { x: number; y: number }) {
    openAdd({ parent: parent.id, at });
  }
  function connect(a: string, b: string) {
    if (a === b) return;
    const existing = mapRef.current.edges.find((e) => (e.from === a && e.to === b) || (e.from === b && e.to === a));
    if (existing) {
      setSel({ kind: 'edge', id: existing.id });
      setExtra([]);
      return;
    }
    const src = byId.get(a);
    const edge = newEdge(a, b, { color: src && !NEUTRAL.has(src.shape) ? src.color : '#8a8478', width: 2 });
    commit((m) => ({ ...m, edges: [...m.edges, edge] }));
    feedback('settle');
    setSel({ kind: 'edge', id: edge.id });
    setExtra([]);
    setStyleOpen(true);
  }
  const patchNode = (nid: string, patch: Partial<MMNode>, key = '') => commit((m) => ({ ...m, nodes: m.nodes.map((n) => (n.id === nid ? { ...n, ...patch } : n)) }), key);
  const patchEdge = (eid: string, patch: Partial<MMEdge>, key = '') => commit((m) => ({ ...m, edges: m.edges.map((e) => (e.id === eid ? { ...e, ...patch } : e)) }), key);
  /** "ab diesem Unterknoten alles in der Farbe": the element and everything that continues from it */
  function colorSubtree(rootId: string, color: string) {
    const m0 = mapRef.current;
    const ids = new Set<string>([rootId]);
    const queue = [rootId];
    while (queue.length) {
      const cur = queue.shift()!;
      for (const e of m0.edges) if (e.from === cur && !ids.has(e.to)) { ids.add(e.to); queue.push(e.to); }
    }
    const skip = new Set(['frame', 'image', 'sticker', 'draw', 'doodle', 'maplink', 'appcard']);
    commit((m) => ({
      ...m,
      nodes: m.nodes.map((n) => (ids.has(n.id) && !skip.has(n.shape) ? { ...n, color, fc: undefined, bc: undefined } : n)),
      edges: m.edges.map((e) => (ids.has(e.from) && ids.has(e.to) ? { ...e, color } : e)),
    }));
    feedback('settle');
  }
  /** style changes apply to everything that is selected */
  function patchSelected(patch: Partial<MMNode>) {
    const ids = new Set(selIds);
    if (!ids.size) return;
    commit(
      (m) => {
        let grp: string | undefined;
        if (patch.ganim === true && ids.size > 1) {
          const gs = new Set(m.nodes.filter((n) => ids.has(n.id)).map((n) => n.grp));
          if (gs.size !== 1 || gs.has(undefined)) grp = createId('grp');
        }
        return {
          ...m,
          nodes: m.nodes.map((n) => {
            if (!ids.has(n.id)) return n;
            const q: Partial<MMNode> = { ...patch };
            if ('shape' in q && NO_RESHAPE.has(n.shape)) delete q.shape;
            if (('look' in q || 'font' in q || 'bold' in q || 'italic' in q) && (n.shape === 'draw' || n.shape === 'image')) {
              delete q.look;
              delete q.font;
              delete q.bold;
              delete q.italic;
            }
            if (grp) q.grp = grp;
            return { ...n, ...q };
          }),
          // connections between the selected things travel with them – also in colour
          edges: patch.color && ids.size > 1 ? m.edges.map((e) => (ids.has(e.from) && ids.has(e.to) ? { ...e, color: patch.color as string } : e)) : m.edges,
        };
      },
      `style:${selIds.join(',')}`,
    );
  }
  function removeSelected(silent = false) {
    if (!sel) return;
    if (sel.kind === 'node') {
      const ids = new Set(selIds.length ? selIds : [sel.id]);
      commit((m) => ({ ...m, nodes: m.nodes.filter((n) => !ids.has(n.id)), edges: m.edges.filter((e) => !ids.has(e.from) && !ids.has(e.to)) }));
    } else commit((m) => ({ ...m, edges: m.edges.filter((e) => e.id !== sel.id) }));
    clearSelection();
    setTextEdit(null);
    setStyleOpen(false);
    if (pageMode) playSound('peel', settings);
    feedback('close');
    if (!silent) say(T.removed);
  }
  function layerSelected(how: LayerMove) {
    const ids = new Set(selIds);
    commit((m) => ({ ...m, nodes: moveLayers(m.nodes, ids, how) }));
  }
  function setRotationSelected(deg: number) {
    if (!selNode) return;
    const ids = new Set(selIds);
    if (ids.size === 1) {
      const r = ((deg % 360) + 360) % 360;
      patchNode(selNode.id, { rot: r ? r : undefined }, `rot:${selNode.id}`);
    } else {
      const cur = Math.round(((selNode.rot ?? 0) + 540) % 360) - 180;
      commit((m) => ({ ...m, nodes: rotateNodes(m.nodes, ids, deg - cur) }), 'rotsel');
    }
  }
  function rotateBySelected(deg: number) {
    const ids = new Set(selIds);
    commit((m) => ({ ...m, nodes: rotateNodes(m.nodes, ids, deg) }));
  }
  function scaleSelected(f: number) {
    const ids = new Set(selIds);
    commit((m) => ({ ...m, nodes: scaleNodes(m.nodes, ids, f) }));
  }
  const grouped = multiSel && selNode?.grp !== undefined && selIds.every((i) => byId.get(i)?.grp === selNode?.grp);
  function toggleGroup() {
    const ids = new Set(selIds);
    if (ids.size < 2) return;
    if (grouped) commit((m) => ({ ...m, nodes: m.nodes.map((n) => (ids.has(n.id) ? { ...n, grp: undefined, ganim: undefined } : n)) }));
    else {
      const g = createId('grp');
      commit((m) => ({ ...m, nodes: m.nodes.map((n) => (ids.has(n.id) ? { ...n, grp: g } : n)) }));
      say(X.groupHint);
    }
  }

  // ---- earlier states: bring back / open as copy ----
  function restoreVersion(v: MapVersion) {
    // the current state is kept first – bringing something back never loses anything
    saveVersion(versionMap(mapRef.current), lang === 'en' ? 'Before bringing an earlier state back' : 'Vor dem Zurückholen', 'auto');
    commit((m) => ({ ...m, title: v.map.title, bg: { ...v.map.bg, img: m.bg.img, imgDim: m.bg.imgDim }, nodes: JSON.parse(JSON.stringify(v.map.nodes)), edges: JSON.parse(JSON.stringify(v.map.edges)) }));
    clearSelection();
    setTextEdit(null);
    say(lang === 'en' ? 'Earlier state is back. (Undo brings the other one back.)' : 'Der frühere Zustand ist zurück. (Mit „Rückgängig“ kommt der andere wieder.)');
  }
  function copyVersion(v: MapVersion) {
    flush();
    const now = new Date().toISOString();
    const copy: MindMap = { ...mapRef.current, id: createId('mm'), title: `${v.map.title || mapRef.current.title} (${lang === 'en' ? 'earlier' : 'früher'})`, createdAt: now, updatedAt: now, parentId: undefined, nodes: JSON.parse(JSON.stringify(v.map.nodes)), edges: JSON.parse(JSON.stringify(v.map.edges)), bg: { ...v.map.bg }, view: undefined };
    mindmapRepo.save(copy);
    setVersionsOpen(false);
    navigate(`/entdecken/mindmap/${copy.id}`);
  }

  // ---- to a new mind map / sub maps ----
  function createFromSelection(title: string, open: boolean) {
    const ids = [...selIds];
    if (!ids.length) return;
    const parts = mapPartsFor(mapRef.current, ids);
    const made = newMap(title || T.untitled, 'empty', lang);
    made.nodes = parts.nodes;
    made.edges = parts.edges;
    made.bg = { ...mapRef.current.bg };
    if (newMapSub) made.parentId = mapRef.current.id;
    mindmapRepo.save(made);
    const b = selectionBounds(copyOf(mapRef.current, ids).nodes);
    const cx = Math.round((b.minX + b.maxX) / 2);
    const cy = Math.round((b.minY + b.maxY) / 2);
    if (newMapRemove) {
      const set = new Set(ids);
      commit((m) => ({ ...m, nodes: m.nodes.filter((n) => !set.has(n.id)), edges: m.edges.filter((e) => !set.has(e.from) && !set.has(e.to)) }));
      clearSelection();
    }
    if (newMapSub) {
      const at = newMapRemove ? { x: cx, y: cy } : { x: Math.round(b.maxX + 220), y: cy };
      addMapLink(made, at);
    }
    setNewMapOpen(false);
    if (open) {
      flush();
      navigate(`/entdecken/mindmap/${made.id}`);
    } else say(fmt(X.newMapMade, { t: made.title }));
  }
  function createSubmap(title: string) {
    const made = newMap(title || T.untitled, 'empty', lang);
    made.parentId = mapRef.current.id;
    made.bg = { ...mapRef.current.bg };
    mindmapRepo.save(made);
    addMapLink(made);
    setSubOpen(false);
    say(X.submapMade);
  }
  function showSubmaps() {
    const linked = new Set(mapRef.current.nodes.filter((n) => n.mapId).map((n) => n.mapId));
    const kids = mindmapRepo.getAll().filter((m) => m.parentId === mapRef.current.id && !m.archived && !linked.has(m.id));
    if (!kids.length) {
      say(X.subsNone);
      return;
    }
    const base = viewCentre();
    const nodes = kids.map((k, i) => newNode({ x: base.x + (i % 2) * 350 - 175, y: base.y + Math.floor(i / 2) * 250, shape: 'maplink', mapId: k.id, text: k.title, fw: 320, fh: 220, color: '#4a8f9e' }));
    commit((m) => ({ ...m, nodes: [...m.nodes, ...nodes] }));
    nodes.forEach((n) => markPop(n.id));
    say(fmt(X.subsShown, { n: nodes.length }));
  }
  function openLinked(n: MMNode) {
    if (n.mapId && mindmapRepo.getById(n.mapId)) {
      flush();
      navigate(`/entdecken/mindmap/${n.mapId}`);
    } else say(X.mapMissing);
  }
  const parentMap = map.parentId && !pageMode ? mindmapRepo.getById(map.parentId) : undefined;
  /** Scrapbook: Seite doppeln (direkt dahinter) / löschen */
  function duplicatePage() {
    flush();
    const b = bookById(mapRef.current.bookId);
    if (!b) return;
    const at = b.pageIds.indexOf(mapRef.current.id) + 1;
    const copy = addScrapPage(b, { at, nodes: mapRef.current.nodes });
    scrapPagesRepo.save({ ...copy, bg: { ...mapRef.current.bg }, day: mapRef.current.day, title: mapRef.current.title });
    say(lang === 'en' ? 'Page copied – it sits right behind this one.' : 'Seite kopiert – sie liegt direkt dahinter.');
  }
  function deletePage() {
    if (!window.confirm(lang === 'en' ? 'Delete this page for good?' : 'Diese Seite endgültig löschen?')) return;
    window.clearTimeout(saveTimer.current);
    const b = bookById(mapRef.current.bookId);
    goneRef.current = true;
    if (b) removePage(b, mapRef.current.id);
    backToBook();
  }
  function archiveMap() {
    flush();
    mindmapRepo.save({ ...mapRef.current, updatedAt: new Date().toISOString(), view: camRef.current?.view, archived: true, archivedAt: new Date().toISOString() });
    goneRef.current = true;
    window.clearTimeout(saveTimer.current);
    navigate('/entdecken/mindmap', { replace: true });
  }

  // ---- keyboard (desktop) ----
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const typing = (e.target as HTMLElement | null)?.closest('input,textarea');
      const mod = e.metaKey || e.ctrlKey;
      const k = e.key.toLowerCase();
      if (mod && k === 'z') {
        e.preventDefault();
        if (e.shiftKey) redo();
        else undo();
      } else if (!typing && mod && k === 'c' && selIds.length) {
        e.preventDefault();
        doCopy();
      } else if (!typing && mod && k === 'x' && selIds.length) {
        e.preventDefault();
        doCut();
      } else if (!typing && mod && k === 'd' && selIds.length) {
        e.preventDefault();
        duplicateSelected();
      } else if (!typing && mod && k === 'a') {
        e.preventDefault();
        selectNodes(mapRef.current.nodes.map((n) => n.id), true);
      } else if (!typing && mod && k === 'g' && multiSel) {
        e.preventDefault();
        toggleGroup();
      } else if (!typing && (e.key === 'Delete' || e.key === 'Backspace') && sel) {
        e.preventDefault();
        removeSelected();
      } else if (!typing && e.key === 'Enter' && sel && selNode && hasText(selNode)) {
        setTextEdit(sel);
      } else if (e.key === 'Escape') {
        setTextEdit(null);
        setMenuOpen(false);
        if (toolRef.current === 'draw' || toolRef.current === 'multi') setTool('select');
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  // ---- pen, eraser, selection rectangle (they take over a one-finger drag on the background) ----
  claimFn.current = (e) => {
    const cm = camRef.current!;
    if (toolRef.current === 'draw') {
      const scale = cm.view.scale;
      const p0 = cm.toWorld(e.clientX, e.clientY);
      if (penRef.current.erase) return startErase(p0, scale);
      let pts = [p0.x, p0.y];
      setLiveStroke(pts);
      return {
        move: (cx, cy) => {
          const p = cm.toWorld(cx, cy);
          const lx = pts[pts.length - 2];
          const ly = pts[pts.length - 1];
          if (Math.hypot(p.x - lx, p.y - ly) < 1.4 / scale) return;
          pts = [...pts, p.x, p.y];
          setLiveStroke(pts);
        },
        up: (cx, cy) => {
          const p = cm.toWorld(cx, cy);
          if (pts.length >= 4) pts = [...pts, p.x, p.y];
          const simple = simplifyPts(pts, 0.7 / scale);
          const s = penRef.current;
          const made = strokeNode(simple, { color: s.color, sw: Math.round((s.sw / scale) * 10) / 10, pen: s.kind });
          setLiveStroke(null);
          if (made) {
            const behind = s.kind === 'water' && s.behind;
            const node: MMNode = { ...made, ...(s.alpha < 1 ? { op: Math.round(s.alpha * 100) / 100 } : {}), ...(behind ? { lock: true } : {}) };
            commit((m) => {
              if (!behind) return { ...m, nodes: [...m.nodes, node] };
              const lo = Math.min(0, ...ensureZ(m.nodes).map((x) => x.z ?? 0));
              return { ...m, nodes: [{ ...node, z: lo - 1 }, ...ensureZ(m.nodes)] };
            });
          }
        },
        cancel: () => setLiveStroke(null),
      };
    }
    if (toolRef.current === 'multi' || e.shiftKey) {
      const p0 = cm.toWorld(e.clientX, e.clientY);
      const base = e.shiftKey ? new Set(selIdsRef.current) : new Set<string>();
      let cur = p0;
      setMarquee({ x0: p0.x, y0: p0.y, x1: p0.x, y1: p0.y });
      return {
        move: (cx, cy) => {
          cur = cm.toWorld(cx, cy);
          setMarquee({ x0: p0.x, y0: p0.y, x1: cur.x, y1: cur.y });
        },
        up: (cx, cy) => {
          cur = cm.toWorld(cx, cy);
          setMarquee(null);
          const scale = cm.view.scale;
          const x0 = Math.min(p0.x, cur.x);
          const x1 = Math.max(p0.x, cur.x);
          const y0 = Math.min(p0.y, cur.y);
          const y1 = Math.max(p0.y, cur.y);
          if ((x1 - x0) * scale < 8 && (y1 - y0) * scale < 8) {
            if (!e.shiftKey) {
              clearSelection();
              setStyleOpen(false);
            }
            return;
          }
          const hit = mapRef.current.nodes.filter((n) => {
            const l = layoutNode(n);
            return n.x + l.w / 2 >= x0 && n.x - l.w / 2 <= x1 && n.y + l.h / 2 >= y0 && n.y - l.h / 2 <= y1;
          });
          // a big frame the rectangle only touches is not what the person meant
          const picks = hit.filter((n) => n.shape !== 'frame' || (n.x >= x0 && n.x <= x1 && n.y >= y0 && n.y <= y1)).map((n) => n.id);
          const ids = [...new Set([...base, ...picks])];
          selectNodes(ids, true);
        },
        cancel: () => setMarquee(null),
      };
    }
    return null;
  };
  const selIdsRef = useRef(selIds);
  selIdsRef.current = selIds;

  function startErase(p0: { x: number; y: number }, scale: number) {
    // the whole gesture is one undo step
    commit((m) => m);
    let changed = false;
    const apply = (x: number, y: number) => {
      const s = penRef.current;
      const r = (s.sw * 1.4 + 8) / scale;
      setEraserAt({ x, y, r });
      const cur = mapRef.current.nodes;
      let out: MMNode[] | null = null;
      for (let i = 0; i < cur.length; i++) {
        const n = cur[i];
        if (n.shape !== 'draw') continue;
        const l = layoutNode(n);
        if (Math.abs(n.x - x) > l.w / 2 + r + 4 || Math.abs(n.y - y) > l.h / 2 + r + 4) continue;
        const pieces = eraseStroke(n, x, y, r);
        if (!pieces) continue;
        if (!out) out = [...cur];
        const idx = out.findIndex((o) => o.id === n.id);
        if (idx < 0) continue;
        const repl = s.whole ? [] : pieces;
        out.splice(idx, 1, ...repl);
      }
      if (out) {
        changed = true;
        const next = out;
        quiet((m) => ({ ...m, nodes: next }));
      }
    };
    apply(p0.x, p0.y);
    return {
      move: (cx: number, cy: number) => {
        const p = camRef.current!.toWorld(cx, cy);
        apply(p.x, p.y);
      },
      up: () => {
        setEraserAt(null);
        if (!changed) hist.current.past.pop();
        bump((n) => n + 1);
      },
      cancel: () => {
        setEraserAt(null);
        if (!changed) hist.current.past.pop();
        bump((n) => n + 1);
      },
    };
  }

  // ---- node pointer handling ----
  const nodeDrag = useRef<{ id: string; sx: number; sy: number; moved: boolean; origin: Record<string, { x: number; y: number }> } | null>(null);
  function containedIds(frame: MMNode): string[] {
    const l = layoutNode(frame);
    return mapRef.current.nodes.filter((n) => n.id !== frame.id && n.shape !== 'frame' && Math.abs(n.x - frame.x) < l.w / 2 && Math.abs(n.y - frame.y) < l.h / 2).map((n) => n.id);
  }
  function nodeDown(e: RPE<SVGGElement>, n: MMNode) {
    e.stopPropagation();
    camRef.current!.stopMomentum();
    try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* fine */ }
    const movers = selSet.has(n.id) ? selIds : withGroupMates(mapRef.current.nodes, [n.id]);
    const origin: Record<string, { x: number; y: number }> = {};
    movers.forEach((mid) => {
      const c = byId.get(mid);
      if (!c) return;
      origin[mid] = { x: c.x, y: c.y };
      if (c.shape === 'frame') containedIds(c).forEach((cid) => { const k = byId.get(cid)!; origin[cid] = { x: k.x, y: k.y }; });
    });
    nodeDrag.current = { id: n.id, sx: e.clientX, sy: e.clientY, moved: false, origin };
  }
  function nodeMove(e: RPE<SVGGElement>) {
    const d = nodeDrag.current;
    if (!d) return;
    if (!d.moved && Math.hypot(e.clientX - d.sx, e.clientY - d.sy) < 6) return;
    if (tool === 'connect') return;
    if (!d.moved) {
      d.moved = true;
      setDraggingId(d.id);
      if (!selSet.has(d.id)) selectNodes([d.id], true);
      setTextEdit(null);
    }
    const s = camRef.current!.view.scale;
    const dx = (e.clientX - d.sx) / s;
    const dy = (e.clientY - d.sy) / s;
    const next: Record<string, { x: number; y: number }> = {};
    Object.entries(d.origin).forEach(([nid, o]) => { next[nid] = { x: o.x + dx, y: o.y + dy }; });
    setDragPos(next);
  }
  function toggleInSelection(id: string) {
    const mates = withGroupMates(mapRef.current.nodes, [id]);
    if (selSet.has(id)) {
      const rest = selIds.filter((i) => !mates.includes(i));
      if (!rest.length) clearSelection();
      else {
        setSel({ kind: 'node', id: rest[0] });
        setExtra(rest.slice(1));
      }
    } else {
      const all = [...selIds, ...mates.filter((m2) => !selIds.includes(m2))];
      setSel({ kind: 'node', id: all[0] });
      setExtra(all.slice(1));
    }
    setTextEdit(null);
    feedback('select');
  }
  function nodeUp(e: RPE<SVGGElement>, n: MMNode) {
    const d = nodeDrag.current;
    nodeDrag.current = null;
    if (!d) return;
    if (d.moved) {
      const pos = dragPosRef.current;
      commit((m) => ({ ...m, nodes: m.nodes.map((x) => (pos[x.id] ? { ...x, x: Math.round(pos[x.id].x), y: Math.round(pos[x.id].y) } : x)) }));
      setDragPos({});
      setDraggingId(null);
      feedback('settle');
      return;
    }
    if (e.type === 'pointercancel') return;
    // a tap
    if (tool === 'connect') {
      if (n.shape === 'draw') return;
      if (!connectFrom) {
        setConnectFrom(n.id);
        setSel({ kind: 'node', id: n.id });
        setExtra([]);
        feedback('select');
      } else if (connectFrom === n.id) {
        setConnectFrom(null);
        setTool('select');
      } else {
        connect(connectFrom, n.id);
        setConnectFrom(null);
        setTool('select');
      }
      return;
    }
    if (tool === 'multi' || e.shiftKey) {
      toggleInSelection(n.id);
      return;
    }
    const now = performance.now();
    const dbl = lastNodeTap.current.id === n.id && now - lastNodeTap.current.t < 400;
    lastNodeTap.current = { t: now, id: n.id };
    const wasOnly = sel?.kind === 'node' && sel.id === n.id && count === 1;
    selectNodes([n.id], true);
    if (n.shape === 'todo' && tickTodoAt(e, n)) {
      lastNodeTap.current = { t: 0, id: '' };
      return;
    }
    if (n.shape === 'maplink') {
      if (dbl) openLinked(n);
    } else if (n.shape === 'appcard') {
      if (dbl) openRef(n);
    } else if (isBlock(n)) {
      if (dbl) setBlockEdit(n.id);
    } else if (hasText(n) && (dbl || (wasOnly && !styleOpen))) setTextEdit({ kind: 'node', id: n.id });
    setMenuOpen(false);
  }
  const dragPosRef = useRef(dragPos);
  dragPosRef.current = dragPos;

  /** a tap on a circle of a to-do list ticks it off (or back) */
  function tickTodoAt(e: RPE<SVGGElement>, n: MMNode): boolean {
    const p = camRef.current!.toWorld(e.clientX, e.clientY);
    const r = (-(n.rot ?? 0) * Math.PI) / 180;
    const dx = p.x - n.x;
    const dy = p.y - n.y;
    const lx = dx * Math.cos(r) - dy * Math.sin(r);
    const ly = dx * Math.sin(r) + dy * Math.cos(r);
    const l = layoutNode(n);
    const T = todoLayout(n, l.fs, fontW(n));
    const row = T.rows.find((q) => Math.abs(ly - q.cy) <= q.h / 2);
    if (!row || lx > T.textX - T.cr * 0.4) return false;
    patchNode(n.id, { items: (n.items ?? []).map((it) => (it.id === row.id ? { ...it, done: it.done ? undefined : true } : it)) });
    feedback(row.done ? 'close' : 'settle');
    return true;
  }
  function openRef(n: MMNode) {
    const route = n.ref ? routeOfRef(n.ref.kind, n.ref.id) : undefined;
    if (!route) {
      say(lang === 'en' ? 'The original is gone – the card stays as it was.' : 'Das Original gibt es nicht mehr – die Karte bleibt, wie sie war.');
      return;
    }
    flush();
    navigate(route);
  }

  // ---- "+" handle: tap = new sub-node, drag = to another node or to empty space ----
  const handleRef = useRef<{ sx: number; sy: number; moved: boolean } | null>(null);
  function handleDown(e: RPE<SVGGElement>, n: MMNode) {
    e.stopPropagation();
    camRef.current!.stopMomentum();
    try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* fine */ }
    handleRef.current = { sx: e.clientX, sy: e.clientY, moved: false };
    void n;
  }
  function handleMove(e: RPE<SVGGElement>, n: MMNode) {
    const h = handleRef.current;
    if (!h) return;
    if (!h.moved && Math.hypot(e.clientX - h.sx, e.clientY - h.sy) < 8) return;
    h.moved = true;
    const p = camRef.current!.toWorld(e.clientX, e.clientY);
    setLinkDrag({ from: n.id, x: p.x, y: p.y });
  }
  function nodeAtPoint(x: number, y: number, exclude: string): MMNode | undefined {
    const list = mapRef.current.nodes.filter((n) => n.id !== exclude && n.shape !== 'draw');
    const hit = (n: MMNode) => {
      const l = layoutNode(n);
      return Math.abs(n.x - x) <= l.w / 2 + 8 && Math.abs(n.y - y) <= l.h / 2 + 8;
    };
    return [...list].reverse().find((n) => n.shape !== 'frame' && hit(n)) ?? list.find((n) => n.shape === 'frame' && hit(n));
  }
  function handleUp(e: RPE<SVGGElement>, n: MMNode) {
    const h = handleRef.current;
    handleRef.current = null;
    const ld = linkDrag;
    setLinkDrag(null);
    if (!h) return;
    if (!h.moved) {
      addChild(n);
      return;
    }
    const p = camRef.current!.toWorld(e.clientX, e.clientY);
    const target = nodeAtPoint(p.x, p.y, n.id);
    if (target) connect(n.id, target.id);
    else if (ld) addChild(n, { x: p.x, y: p.y });
  }

  // ---- edge: select, bend ----
  const bendRef = useRef<{ id: string } | null>(null);
  function bendDown(e: RPE<SVGGElement>, edge: MMEdge) {
    e.stopPropagation();
    try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* fine */ }
    bendRef.current = { id: edge.id };
    setBendDrag({ id: edge.id, bend: edge.bend });
  }
  function bendMove(e: RPE<SVGGElement>, edge: MMEdge) {
    if (!bendRef.current) return;
    const a = byId.get(edge.from);
    const b = byId.get(edge.to);
    if (!a || !b) return;
    const p = camRef.current!.toWorld(e.clientX, e.clientY);
    const r = dragEdgeHandle(edge, a, b, layoutNode(a), layoutNode(b), p);
    setBendDrag({ id: edge.id, bend: r.bend ?? edge.bend, amp: r.amp ?? edge.amp });
  }
  function bendUp(edge: MMEdge) {
    if (bendRef.current && bendDrag) patchEdge(edge.id, { bend: Math.round(bendDrag.bend), ...(bendDrag.amp !== undefined ? { amp: bendDrag.amp } : {}) });
    bendRef.current = null;
    setBendDrag(null);
  }

  // ---- frames and map cards: resize ----
  const resizeRef = useRef<{ sx: number; sy: number; fw: number; fh: number } | null>(null);
  function resizeDown(e: RPE<SVGGElement>, n: MMNode) {
    e.stopPropagation();
    try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* fine */ }
    const l = layoutNode(n);
    resizeRef.current = { sx: e.clientX, sy: e.clientY, fw: l.w, fh: l.h };
    setResizeDrag({ id: n.id, fw: l.w, fh: l.h });
  }
  function resizeMove(e: RPE<SVGGElement>, n: MMNode) {
    const r = resizeRef.current;
    if (!r) return;
    const s = camRef.current!.view.scale;
    setResizeDrag({ id: n.id, fw: Math.max(isBlock(n) ? 160 : 140, r.fw + ((e.clientX - r.sx) / s) * 2), fh: isBlock(n) ? r.fh : Math.max(100, r.fh + ((e.clientY - r.sy) / s) * 2) });
  }
  function resizeUp(n: MMNode) {
    if (resizeRef.current && resizeDrag) patchNode(n.id, isBlock(n) ? { fw: Math.round(resizeDrag.fw) } : { fw: Math.round(resizeDrag.fw), fh: Math.round(resizeDrag.fh) });
    resizeRef.current = null;
    setResizeDrag(null);
  }

  // ---- everything else: scale handle (corner) and rotate handle (above) ----
  const scaleRef = useRef<{ cx: number; cy: number; d0: number; sc0: number } | null>(null);
  function scaleDown(e: RPE<SVGGElement>, n: MMNode) {
    e.stopPropagation();
    try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* fine */ }
    const p = camRef.current!.toWorld(e.clientX, e.clientY);
    scaleRef.current = { cx: n.x, cy: n.y, d0: Math.max(8, Math.hypot(p.x - n.x, p.y - n.y)), sc0: n.sc ?? 1 };
    setScaleDrag({ id: n.id, sc: n.sc ?? 1 });
  }
  function scaleMove(e: RPE<SVGGElement>, n: MMNode) {
    const r = scaleRef.current;
    if (!r) return;
    const p = camRef.current!.toWorld(e.clientX, e.clientY);
    const sc = Math.min(8, Math.max(0.2, r.sc0 * (Math.hypot(p.x - r.cx, p.y - r.cy) / r.d0)));
    setScaleDrag({ id: n.id, sc });
  }
  function scaleUp(n: MMNode) {
    if (scaleRef.current && scaleDrag) patchNode(n.id, { sc: Math.round(scaleDrag.sc * 1000) / 1000 });
    scaleRef.current = null;
    setScaleDrag(null);
  }
  // ---- one-sided pulling: wider / taller to the left, right, top or bottom (the opposite side stays where it is) ----
  type Side = 'l' | 'r' | 't' | 'b';
  const sideRef = useRef<{ side: Side; w0: number; h0: number; n: MMNode; px: number; py: number } | null>(null);
  function sideDown(e: RPE<SVGGElement>, n: MMNode, side: Side) {
    e.stopPropagation();
    try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* fine */ }
    const l = layoutNode(n);
    const p = camRef.current!.toWorld(e.clientX, e.clientY);
    sideRef.current = { side, w0: l.w, h0: l.h, n, px: p.x, py: p.y };
    setSideDrag({ id: n.id, patch: {} });
  }
  function sideMove(e: RPE<SVGGElement>) {
    const r = sideRef.current;
    if (!r) return;
    const p = camRef.current!.toWorld(e.clientX, e.clientY);
    const a = ((r.n.rot ?? 0) * Math.PI) / 180;
    const dx = p.x - r.px;
    const dy = p.y - r.py;
    const lx = dx * Math.cos(a) + dy * Math.sin(a);
    const ly = -dx * Math.sin(a) + dy * Math.cos(a);
    const horiz = r.side === 'l' || r.side === 'r';
    const block = isBlock(r.n);
    const frameLike = r.n.shape === 'frame' || r.n.shape === 'maplink';
    if (block && !horiz) return;
    const delta = horiz ? (r.side === 'r' ? lx : -lx) : r.side === 'b' ? ly : -ly;
    const minW = block ? (r.n.shape === 'proscons' ? 220 : 160) : frameLike ? 140 : 40;
    const minH = frameLike ? 100 : 30;
    const w1 = horiz ? Math.max(minW, r.w0 + delta) : r.w0;
    const h1 = horiz ? r.h0 : Math.max(minH, r.h0 + delta);
    const used = horiz ? w1 - r.w0 : h1 - r.h0;
    const shift = (used / 2) * (r.side === 'r' || r.side === 'b' ? 1 : -1);
    const sl = horiz ? shift : 0;
    const st = horiz ? 0 : shift;
    const patch: Partial<MMNode> = { x: Math.round(r.n.x + sl * Math.cos(a) - st * Math.sin(a)), y: Math.round(r.n.y + sl * Math.sin(a) + st * Math.cos(a)) };
    if (block) patch.fw = Math.round(w1);
    else if (frameLike) { patch.fw = Math.round(w1); patch.fh = Math.round(h1); }
    else {
      patch.sx = Math.round((r.n.sx ?? 1) * (w1 / r.w0) * 1000) / 1000;
      patch.sy = Math.round((r.n.sy ?? 1) * (h1 / r.h0) * 1000) / 1000;
    }
    setSideDrag({ id: r.n.id, patch });
  }
  function sideUp(n: MMNode) {
    if (sideRef.current && sideDrag) patchNode(n.id, sideDrag.patch);
    sideRef.current = null;
    setSideDrag(null);
  }
  const rotRef = useRef<{ cx: number; cy: number } | null>(null);
  function rotDown(e: RPE<SVGGElement>, n: MMNode) {
    e.stopPropagation();
    try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* fine */ }
    rotRef.current = { cx: n.x, cy: n.y };
    setRotDrag({ id: n.id, rot: n.rot ?? 0 });
  }
  function rotMove(e: RPE<SVGGElement>, n: MMNode) {
    const r = rotRef.current;
    if (!r) return;
    const p = camRef.current!.toWorld(e.clientX, e.clientY);
    let deg = (Math.atan2(p.y - r.cy, p.x - r.cx) * 180) / Math.PI + 90;
    deg = ((deg % 360) + 360) % 360;
    const snapped = Math.round(deg / 15) * 15;
    if (Math.abs(snapped - deg) < 4) deg = snapped % 360;
    setRotDrag({ id: n.id, rot: Math.round(deg * 10) / 10 });
  }
  function rotUp(n: MMNode) {
    if (rotRef.current && rotDrag) patchNode(n.id, { rot: rotDrag.rot ? rotDrag.rot : undefined });
    rotRef.current = null;
    setRotDrag(null);
  }

  // ---- sharing / printing / menu ----
  async function shareLink() {
    const hasPhotos = mapRef.current.nodes.some((n) => n.img);
    const forLink = hasPhotos ? { ...mapRef.current, nodes: mapRef.current.nodes.map((n) => (n.img ? { ...n, img: undefined, shape: 'rounded' as const, text: n.text || '📷' } : n)) } : mapRef.current;
    if (hasPhotos) say(T.shareNoPhotosInLink);
    const token = await encodeMap(toPayload(forLink, settings.userName));
    const url = `${window.location.origin}/entdecken/mindmap/importieren?d=${encodeURIComponent(token)}`;
    if (url.length > 7000) say(T.shareTooBig);
    await shareOrCopy({ title: map.title, text: buildShareText({ kind: 'mindmap', title: map.title || T.pageTitle, url, from: settings.userName, lang }) }, T.shareCopied);
  }
  async function shareFile() {
    const payload = JSON.stringify(toPayload(mapRef.current, settings.userName));
    await deliverTextFile(payload, `${(map.title || 'mindmap').replace(/[^\p{L}\p{N}_-]+/gu, '_')}.mindmap.json`, 'application/json', map.title || 'Mindmap');
  }
  const [printImages, setPrintImages] = useState<{ overview?: string; tiles: (string | undefined)[] } | undefined>(undefined);
  const [snapMsg, setSnapMsg] = useState<string | null>(null);
  async function print() {
    flush();
    if (pageMode) {
      // eine Scrapbook-Seite = eine A4-Seite
      const { bytes, failed } = await buildScrapPdf([mapRef.current]);
      const r = await deliverPdf(bytes, safeFilename(mapRef.current.title || 'scrapbook-seite', 'scrapbook'), mapRef.current.title || 'Scrapbook');
      if (r === 'failed' || failed) say(lang === 'en' ? 'The PDF could not be saved.' : 'Das PDF konnte nicht gespeichert werden.');
      return;
    }
    // the drawings become real pictures first, so they are on the page for sure
    let imgs: Awaited<ReturnType<typeof mindmapPrintImages>> | undefined;
    try {
      imgs = await mindmapPrintImages(mapRef.current);
      if (!imgs.overview) imgs = undefined;
    } catch {
      imgs = undefined;
    }
    setPrintImages(imgs);
    setPrinting(true);
    setTimeout(() => triggerPrint(T.pdf, 'mindmap'), imgs ? 300 : 80);
  }
  /** photo button: the map as it looks right now, saved as a picture */
  async function takeSnapshot() {
    flush();
    setMenuOpen(false);
    const blob = pageMode ? await scrapPagePng(mapRef.current) : await mindmapSnapshotPng(mapRef.current);
    let msg: string;
    if (!blob) msg = lang === 'en' ? 'The picture could not be made on this device.' : 'Das Bild ließ sich auf diesem Gerät nicht erstellen.';
    else {
      const r = await deliverImage(blob, `${(map.title || 'mindmap').replace(/[^\p{L}\p{N}_-]+/gu, '_')}-${stamp()}.png`, map.title || 'Mindmap');
      msg = r === 'cancelled' ? '' : r === 'shared' ? (lang === 'en' ? 'Picture ready – save it from the share menu.' : 'Bild ist bereit – im Teilen-Menü sichern.') : (lang === 'en' ? 'Picture saved to your downloads.' : 'Bild wurde in deinen Downloads gespeichert.');
    }
    if (msg) {
      setSnapMsg(msg);
      setTimeout(() => setSnapMsg(null), 3500);
    }
  }
  useEffect(() => {
    const clear = () => setPrinting(false);
    window.addEventListener('afterprint', clear);
    return () => window.removeEventListener('afterprint', clear);
  }, []);
  function duplicateMap() {
    flush();
    const now = new Date().toISOString();
    const copy: MindMap = { ...mapRef.current, id: createId('mm'), title: `${mapRef.current.title} (2)`, createdAt: now, updatedAt: now };
    mindmapRepo.save(copy);
    navigate(`/entdecken/mindmap/${copy.id}`, { replace: true });
  }
  function deleteMap() {
    if (!window.confirm(T.deleteMapConfirm)) return;
    window.clearTimeout(saveTimer.current);
    const gone = mapRef.current.id;
    // sub maps stay – they just become top level maps
    mindmapRepo.getAll().filter((m) => m.parentId === gone).forEach((m) => mindmapRepo.save({ ...m, parentId: undefined }));
    mindmapRepo.remove(gone);
    deleteVersionsOf(gone);
    goneRef.current = true;
    goBack(navigate, '/entdecken/mindmap');
  }
  // never write a deleted or archived map back on unmount
  useEffect(() => {
    return () => {
      if (goneRef.current) window.clearTimeout(saveTimer.current);
    };
  }, []);

  // ---- render ----
  const view = cam.view;
  const posOf = (n: MMNode): MMNode => {
    const dp = dragPos[n.id];
    const rs = resizeDrag?.id === n.id ? resizeDrag : null;
    const sd = scaleDrag?.id === n.id ? scaleDrag : null;
    const rd = rotDrag?.id === n.id ? rotDrag : null;
    const sid = sideDrag?.id === n.id ? sideDrag.patch : null;
    return { ...n, ...(dp ?? {}), ...(sid ?? {}), ...(rs ? { fw: rs.fw, fh: rs.fh } : {}), ...(sd ? { sc: sd.sc } : {}), ...(rd ? { rot: rd.rot } : {}) };
  };
  const nodes = map.nodes.map(posOf);
  const nById = new Map(nodes.map((n) => [n.id, n]));
  const float = !settings.reduceMotion && nodes.length < 60;
  const animate = animOn && !settings.reduceMotion && tool !== 'draw';
  const items = orderedItems({ nodes, edges: map.edges });
  const centres = useMemo(() => (animate ? groupCentresOf(nodes) : undefined), [animate, nodes]);
  const edgeGeoms = map.edges.map((e) => {
    const a = nById.get(e.from);
    const b = nById.get(e.to);
    if (!a || !b) return null;
    const live = bendDrag?.id === e.id ? { ...e, bend: bendDrag.bend, amp: bendDrag.amp ?? e.amp } : e;
    return { e: live, g: edgeGeometry(live, a, b, layoutNode(a), layoutNode(b), live.bend) };
  }).filter(Boolean) as { e: MMEdge; g: ReturnType<typeof edgeGeometry> }[];
  const geomOf = new Map(edgeGeoms.map((x) => [x.e.id, x]));

  const textTarget = textEdit?.kind === 'node' ? byId.get(textEdit.id) : textEdit?.kind === 'edge' ? map.edges.find((e) => e.id === textEdit.id) : undefined;
  const textValue = textEdit?.kind === 'node' ? (textTarget as MMNode | undefined)?.text ?? '' : (textTarget as MMEdge | undefined)?.label ?? '';
  const ctlBtn = 'w-10 h-10 rounded-full bg-[var(--color-surface)] shadow-[var(--shadow-sm)] flex items-center justify-center text-[var(--color-text-muted)] disabled:opacity-40';
  const barBtn = (active = false) =>
    `flex flex-col items-center justify-center gap-0.5 min-w-[58px] py-2 px-2 rounded-[var(--radius-md)] text-[11.5px] shrink-0 ${active ? 'text-[var(--color-primary)] bg-[var(--color-primary-soft)]' : 'text-[var(--color-text-muted)]'}`;
  const fitAll = () => (pageMode ? cam.fit(PAGE_BOUNDS, 18) : cam.fit(mapBounds(mapRef.current), 56));
  const actions: StyleActions = {
    layer: layerSelected,
    rotateBy: rotateBySelected,
    setRotation: setRotationSelected,
    scaleBy: scaleSelected,
    toggleGroup,
    grouped,
    editContent: selNode && isBlock(selNode) ? () => setBlockEdit(selNode.id) : undefined,
    openRef: selNode?.shape === 'appcard' ? () => openRef(selNode) : undefined,
  };
  /** "Fixieren": the selected elements stay exactly where they are – they can no longer be picked or moved by accident */
  const lockSelected = () => {
    const ids = new Set(selIds);
    if (ids.size === 0) return;
    commit((m) => ({ ...m, nodes: m.nodes.map((n) => (ids.has(n.id) ? { ...n, lock: true } : n)) }));
    clearSelection();
    setStyleOpen(false);
    setTextEdit(null);
    say(lang === 'en' ? `🔒 Fixed (${ids.size}). Release it via the lock chip at the top.` : `🔒 Fixiert (${ids.size}). Lösen geht über das Schloss oben.`);
  };
  /** one tap: whole page → 100 % → 200 % → whole page */
  const cycleZoom = () => {
    const sc = view.scale;
    if (sc < 0.95) cam.zoomAt(1 / sc);
    else if (sc < 1.9) cam.zoomAt(2 / sc);
    else fitAll();
  };
  const lockedCount = map.nodes.filter((n) => n.lock).length;
  const selBounds = multiSel ? selectionBounds(selIds.map((i) => nById.get(i)).filter(Boolean) as MMNode[]) : null;
  const sn = selNode ? nById.get(selNode.id) : undefined;
  const snL = sn ? layoutNode(sn) : null;
  const drawing = tool === 'draw';
  const pwLive = penWidth({ sw: pen.sw / view.scale, pen: pen.kind });
  const mapColors = useMemo(() => colorsOfMap(map.nodes, map.edges), [map.nodes, map.edges]);
  const mapPhotos = useMemo(() => map.nodes.filter((n) => n.img).map((n) => n.img as string).slice(0, 12), [map.nodes]);

  useEffect(() => { setMoreOpen(false); }, [sel?.kind, (sel as { id?: string } | null)?.id, tool]);
  const quickOn = !!selNode && quickOpen && !styleOpen && !drawing && !layersOpen && tool === 'select';
  const moreOn = moreOpen && !drawing && !layersOpen && !styleOpen && !quickOpen;
  const panelsOn = moreOn || (layersOpen && !drawing) || (!!(selNode || selEdge) && styleOpen && !drawing && !layersOpen) || quickOn;
  /** buttons in the "Mehr" sheet: wide, with icon and full word, so rarely used things stay findable without crowding the bar */
  const moreChip = (testId: string, icon: React.ReactNode, label: string, onClick: () => void, opts: { active?: boolean; danger?: boolean; keepOpen?: boolean } = {}) => (
    <button key={testId} type="button" data-testid={testId} aria-pressed={opts.active ? true : undefined}
      onClick={() => { if (!opts.keepOpen) setMoreOpen(false); onClick(); }}
      className={`flex items-center gap-2 px-3 py-2.5 rounded-[var(--radius-md)] border text-[13.5px] text-left ${opts.active ? 'border-[var(--color-primary)] bg-[var(--color-primary-soft)] text-[var(--color-primary)]' : 'border-[var(--color-border-strong)] text-[var(--color-text)]'}`}>
      {icon}<span className="leading-tight">{label}</span>
    </button>
  );
  const moreBtnBar = (testId = 'mm-more') => (
    <button type="button" onClick={() => { setMoreOpen((v) => !v); setStyleOpen(false); setQuickOpen(false); setLayersOpen(false); }} className={barBtn(moreOn)} aria-expanded={moreOn} data-testid={testId}><MoreHorizontal size={19} />{lang === 'en' ? 'More' : 'Mehr'}</button>
  );
  const barButtons = (
    <>
                {!sel && tool !== 'multi' && (
                  <>
                    {!pageMode && <button type="button" onClick={addNode} className={barBtn()} data-testid="mm-add-node"><Plus size={20} />{T.addNode}</button>}
                    <button type="button" onClick={addFreeText} className={barBtn()} data-testid="mm-add-text"><Type size={19} />{X.addText}</button>
                    <button type="button" onClick={addNote} className={barBtn()} data-testid="mm-add-note"><StickyNote size={19} />{T.addNote}</button>
                    {clipNow && clipNow.nodes.length > 0 && (
                      <button type="button" onClick={() => pasteClip()} className={barBtn()} data-testid="mm-paste-clip"><ClipboardPaste size={19} />{X.paste}</button>
                    )}
                    <button type="button" onClick={() => openAdd()} className={barBtn()} data-testid="mm-add-more"><ListChecks size={19} />{lang === 'en' ? 'Add …' : 'Hinzufügen …'}</button>
                    <button type="button" onClick={() => { setTool('multi'); setConnectFrom(null); }} className={barBtn()} data-testid="mm-multi"><BoxSelect size={19} />{X.multi}</button>
                    {!pageMode && <button type="button" onClick={() => { setTool(tool === 'connect' ? 'select' : 'connect'); setConnectFrom(null); }} className={barBtn(tool === 'connect')} data-testid="mm-connect"><Spline size={19} />{T.connect}</button>}
                    {moreBtnBar()}
                  </>
                )}
                {!sel && tool === 'multi' && (
                  <>
                    <button type="button" onClick={() => selectNodes(mapRef.current.nodes.map((n) => n.id), true)} className={barBtn()} data-testid="mm-select-all"><BoxSelect size={19} />{X.selectAll}</button>
                    {clipNow && clipNow.nodes.length > 0 && (
                      <button type="button" onClick={() => pasteClip()} className={barBtn()} data-testid="mm-paste-clip"><ClipboardPaste size={19} />{X.paste}</button>
                    )}
                    <button type="button" onClick={() => setTool('select')} className={barBtn()} data-testid="mm-multi-done"><Check size={19} />{X.multiDone}</button>
                  </>
                )}
                {selNode && !multiSel && (
                  <>
                    {hasText(selNode) && <button type="button" onClick={() => setTextEdit({ kind: 'node', id: selNode.id })} className={barBtn(!!textEdit)} data-testid="mm-edit-text"><Type size={19} />{T.text}</button>}
                    {isBlock(selNode) && selNode.shape !== 'appcard' && <button type="button" onClick={() => setBlockEdit(selNode.id)} className={barBtn()} data-testid="mm-edit-content"><ListChecks size={19} />{lang === 'en' ? 'Content' : 'Inhalt'}</button>}
                    <button type="button" onClick={() => { setQuickOpen((v) => !v); setStyleOpen(false); setLayersOpen(false); }} className={barBtn(quickOn)} data-testid="mm-quick-color"><span className="w-[19px] h-[19px] rounded-full inline-block" style={{ background: selNode.fc ?? selNode.color, border: '1.5px solid rgba(0,0,0,0.25)' }} />{lang === 'en' ? 'Colour' : 'Farbe'}</button>
                    <button type="button" onClick={() => { setStyleOpen((v) => !v); setLayersOpen(false); setQuickOpen(false); }} className={barBtn(styleOpen)} data-testid="mm-style"><Palette size={19} />{T.style}</button>
                    {selNode.shape === 'appcard' && <button type="button" onClick={() => openRef(selNode)} className={barBtn()} data-testid="mm-ref-open-btn"><ExternalLink size={19} />{lang === 'en' ? 'Open original' : 'Original öffnen'}</button>}
                    {selNode.shape === 'maplink' && <button type="button" onClick={() => openLinked(selNode)} className={barBtn()} data-testid="mm-open-map"><ExternalLink size={19} />{X.openMap}</button>}
                    {!pageMode && selNode.shape !== 'frame' && selNode.shape !== 'draw' && <button type="button" onClick={() => addChild(selNode)} className={barBtn()} data-testid="mm-add-child"><CornerDownRight size={19} />{T.child}</button>}
                    {selNode.shape !== 'draw' && <button type="button" onClick={() => { setTool('connect'); setConnectFrom(selNode.id); }} className={barBtn()} data-testid="mm-connect-from"><Spline size={19} />{T.connect}</button>}
                    {moreBtnBar()}
                    <button type="button" onClick={lockSelected} className={barBtn()} data-testid="mm-lock-quick"><Lock size={18} />{lang === 'en' ? 'Fix' : 'Fixieren'}</button>
                    {pageMode && <button type="button" onClick={saveAsSticker} className={barBtn()} data-testid="mm-save-sticker"><Star size={19} />{lang === 'en' ? 'Keep as sticker' : 'Als Sticker merken'}</button>}
                    <button type="button" onClick={() => removeSelected()} className={`${barBtn()} !text-[var(--color-danger)]`} data-testid="mm-remove"><Trash2 size={18} />{T.remove}</button>
                  </>
                )}
                {selNode && multiSel && (
                  <>
                    <button type="button" onClick={() => setStyleOpen((v) => !v)} className={barBtn(styleOpen)} data-testid="mm-style"><Palette size={19} />{T.style}</button>
                    <button type="button" onClick={() => { setQuickOpen((v) => !v); setStyleOpen(false); setLayersOpen(false); }} className={barBtn(quickOn)} data-testid="mm-quick-color"><span className="w-[19px] h-[19px] rounded-full inline-block" style={{ background: selNode.fc ?? selNode.color, border: '1.5px solid rgba(0,0,0,0.25)' }} />{lang === 'en' ? 'Colour' : 'Farbe'}</button>
                    {moreBtnBar()}
                    <button type="button" onClick={lockSelected} className={barBtn()} data-testid="mm-lock-quick"><Lock size={18} />{lang === 'en' ? 'Fix' : 'Fixieren'}</button>
                    <button type="button" onClick={() => removeSelected()} className={`${barBtn()} !text-[var(--color-danger)]`} data-testid="mm-remove"><Trash2 size={18} />{T.remove}</button>
                  </>
                )}
                {selEdge && (
                  <>
                    <button type="button" onClick={() => setTextEdit({ kind: 'edge', id: selEdge.id })} className={barBtn(!!textEdit)} data-testid="mm-edge-text"><Type size={19} />{T.labelBtn}</button>
                    <button type="button" onClick={() => setStyleOpen((v) => !v)} className={barBtn(styleOpen)} data-testid="mm-edge-style"><Palette size={19} />{T.style}</button>
                    <button type="button" onClick={() => removeSelected()} className={`${barBtn()} !text-[var(--color-danger)]`} data-testid="mm-remove"><Trash2 size={18} />{T.remove}</button>
                  </>
                )}
                {sel && (
                  <button type="button" onClick={() => { clearSelection(); setStyleOpen(false); setTextEdit(null); if (tool === 'multi') setTool('select'); }} aria-label={T.close} className={barBtn()} data-testid="mm-deselect"><ChevronDown size={20} /></button>
                )}
    </>
  );

  return (
    <MapColorsContext.Provider value={mapColors}>
    <MapPhotosContext.Provider value={mapPhotos}>
      <div className={`fixed inset-0 z-[150] no-print select-none ${animOn ? '' : 'mm-paused'}`} style={pageMode ? { background: 'radial-gradient(ellipse at 50% 30%, #8a7152 0%, #6a5439 60%, #4c3b28 100%)' } : { background: bgCss(map.bg.tone) }} data-has-bgimg={map.bg.img && !pageMode ? 'true' : undefined} data-pagemode={pageMode ? 'true' : undefined} data-testid="mindmap-editor" data-tool={tool} data-anim={animate ? 'on' : 'off'}>
        {map.bg.img && !pageMode && (
          <>
            <div className="absolute inset-0 pointer-events-none" style={{ backgroundImage: `url(${map.bg.img})`, backgroundSize: 'cover', backgroundPosition: 'center' }} data-testid="mm-bgimg" />
            {(map.bg.imgDim ?? 0) > 0 && <div className="absolute inset-0 pointer-events-none" style={{ background: bgColor(map.bg.tone), opacity: map.bg.imgDim }} />}
          </>
        )}
        {/* canvas */}
        <div ref={containerRef} className="absolute inset-0 touch-none" {...cam.bind} style={{ cursor: drawing ? 'crosshair' : cam.gesturing ? 'grabbing' : 'default' }} data-testid="mm-canvas">
          <svg width="100%" height="100%" style={{ display: 'block' }} data-testid="mm-svg" data-scale={view.scale.toFixed(3)}>
            <SceneProvider uid={uid} resolveMap={resolveMap}>
              <SceneDefs uid={uid} />
              <g transform={`translate(${view.tx},${view.ty}) scale(${view.scale})`}>
                {pageMode ? (
                  <>
                    <rect x={PAGE_BOUNDS.minX + 6} y={PAGE_BOUNDS.minY + 10} width={PAGE_BOUNDS.maxX - PAGE_BOUNDS.minX} height={PAGE_BOUNDS.maxY - PAGE_BOUNDS.minY} fill="rgba(20,12,4,.38)" filter={`url(#${uid}-pshadow)`} />
                    <defs><filter id={`${uid}-pshadow`} x="-5%" y="-5%" width="110%" height="110%"><feGaussianBlur stdDeviation="9" /></filter></defs>
                    <PaperLayer bg={map.bg} uid={uid} />
                  </>
                ) : (
                  !map.bg.img && <BackgroundPattern kind={map.bg.kind} dark={dark} uid={uid} />
                )}
                <g style={{ pointerEvents: drawing ? 'none' : undefined }}>
                  {items.map((it) => {
                    if (it.kind === 'edge') {
                      const gm = geomOf.get(it.edge.id);
                      if (!gm) return null;
                      return <EdgeView key={it.edge.id} edge={gm.e} geom={gm.g} bg={bgc} selected={(sel?.kind === 'edge' && sel.id === it.edge.id) || (multiSel && selSet.has(it.edge.from) && selSet.has(it.edge.to))} onPointerDown={(ev) => { ev.stopPropagation(); setSel({ kind: 'edge', id: it.edge.id }); setExtra([]); setTextEdit(null); setStyleOpen(true); setMenuOpen(false); }} />;
                    }
                    const n = it.node;
                    const isSel = selSet.has(n.id);
                    return (
                      <g key={n.id} onPointerDown={(e) => nodeDown(e, n)} onPointerMove={nodeMove} onPointerUp={(e) => nodeUp(e, n)} onPointerCancel={(e) => nodeUp(e, n)} style={n.lock ? { pointerEvents: 'none' } : undefined} data-locked={n.lock ? '1' : undefined}>
                        {n.shape === 'frame' && <FrameHit node={n} />}
                        <NodeView node={n} bg={bgc} selected={isSel} lifted={draggingId === n.id} pop={popIds.has(n.id)} float={n.shape !== 'frame' && n.shape !== 'draw' && !n.anim && float && draggingId !== n.id} placeholder={n.shape === 'frame' ? T.newText.replace(' …', '') : T.newText.replace(' …', '')} animate={animate} groupCentre={centres?.get(n.id)} memoDot={!!n.memo} />
                        {(n.shape === 'frame' || n.shape === 'maplink' || isBlock(n)) && sel?.kind === 'node' && sel.id === n.id && !multiSel && !draggingId && (
                          <g
                            transform={`translate(${n.x + layoutNode(n).w / 2},${n.y + layoutNode(n).h / 2})`}
                            onPointerDown={(e) => resizeDown(e, n)}
                            onPointerMove={(e) => resizeMove(e, n)}
                            onPointerUp={() => resizeUp(n)}
                            className="mm-handle"
                            data-testid="mm-resize"
                          >
                            <circle r={16} fill="transparent" />
                            <circle r={7} fill="#fff" stroke="#3e7c63" strokeWidth={2.5} />
                          </g>
                        )}
                      </g>
                    );
                  })}
                  {edgeGeoms.map(({ e, g }) =>
                    e.label ? (
                      <g key={`l-${e.id}`} onPointerDown={(ev) => { ev.stopPropagation(); setSel({ kind: 'edge', id: e.id }); setExtra([]); setStyleOpen(true); }} data-testid={`mm-edge-label-${e.id}`}>
                        <EdgeLabel text={e.label} x={g.mid.x} y={g.mid.y} color={e.color} bg={bgc} />
                      </g>
                    ) : null,
                  )}
                  {/* handles of the selected thing */}
                  {sn && snL && !multiSel && !draggingId && !textEdit && tool === 'select' && (
                    <>
                      {(['l', 'r', 't', 'b'] as const).filter((sd) => {
                        if (sn.shape === 'draw' || sn.shape === 'doodle' || sn.shape === 'image' || sn.shape === 'sticker') return false;
                        if (isBlock(sn)) return sd === 'l' || sd === 'r';
                        return true;
                      }).map((sd) => {
                        const px = sd === 'l' ? -snL.w / 2 : sd === 'r' ? snL.w / 2 : 0;
                        const py = sd === 't' ? -snL.h / 2 : sd === 'b' ? snL.h / 2 : 0;
                        const pt = rotPt(sn, px, py);
                        const vertical = sd === 'l' || sd === 'r';
                        return (
                          <g key={sd} transform={`translate(${pt.x},${pt.y}) rotate(${sn.rot ?? 0})`} onPointerDown={(e) => sideDown(e, sn, sd)} onPointerMove={(e) => sideMove(e)} onPointerUp={() => sideUp(sn)} className="mm-handle" data-testid={`mm-side-${sd}`} style={{ cursor: vertical ? 'ew-resize' : 'ns-resize' }}>
                            <rect x={vertical ? -14 : -22} y={vertical ? -22 : -14} width={vertical ? 28 : 44} height={vertical ? 44 : 28} fill="transparent" />
                            <rect x={vertical ? -4 : -11} y={vertical ? -11 : -4} width={vertical ? 8 : 22} height={vertical ? 22 : 8} rx={4} fill="#fff" stroke="#3e7c63" strokeWidth={2} />
                          </g>
                        );
                      })}
                      {sn.shape !== 'frame' && sn.shape !== 'draw' && (
                        <g transform={`translate(${rotPt(sn, snL.w / 2 + 26, 0).x},${rotPt(sn, snL.w / 2 + 26, 0).y})`} onPointerDown={(e) => handleDown(e, sn)} onPointerMove={(e) => handleMove(e, sn)} onPointerUp={(e) => handleUp(e, sn)} className="mm-handle" data-testid="mm-plus-handle">
                          <circle r={22} fill="transparent" />
                          <circle r={14} fill="#3e7c63" className="mm-shadow" />
                          <path d="M -6 0 H 6 M 0 -6 V 6" stroke="#fff" strokeWidth={2.6} strokeLinecap="round" />
                        </g>
                      )}
                      {sn.shape !== 'draw' && (
                        <g transform={`translate(${rotPt(sn, 0, snL.h / 2 + 34).x},${rotPt(sn, 0, snL.h / 2 + 34).y})`} onPointerDown={(e) => { e.stopPropagation(); }} onPointerUp={(e) => { e.stopPropagation(); duplicateSelected(); }} className="mm-handle" data-testid="mm-dup-handle">
                          <title>{lang === 'en' ? 'Duplicate' : 'Duplizieren'}</title>
                          <circle r={20} fill="transparent" />
                          <circle r={13} fill="#fff" stroke="#3e7c63" strokeWidth={2.2} />
                          <rect x={-6} y={-6} width={8.5} height={8.5} rx={1.6} fill="none" stroke="#3e7c63" strokeWidth={1.6} />
                          <rect x={-2.5} y={-2.5} width={8.5} height={8.5} rx={1.6} fill="#fff" stroke="#3e7c63" strokeWidth={1.6} />
                        </g>
                      )}
                      {sn.shape !== 'frame' && sn.shape !== 'maplink' && (
                        <>
                          {!isBlock(sn) && (
                            <g transform={`translate(${rotPt(sn, snL.w / 2, snL.h / 2).x},${rotPt(sn, snL.w / 2, snL.h / 2).y})`} onPointerDown={(e) => scaleDown(e, sn)} onPointerMove={(e) => scaleMove(e, sn)} onPointerUp={() => scaleUp(sn)} className="mm-handle" data-testid="mm-scale-handle" style={{ cursor: 'nwse-resize' }}>
                              <circle r={18} fill="transparent" />
                              <rect x={-6.5} y={-6.5} width={13} height={13} rx={3} fill="#fff" stroke="#3e7c63" strokeWidth={2.5} />
                            </g>
                          )}
                          <g transform={`translate(${rotPt(sn, 0, -snL.h / 2 - 32).x},${rotPt(sn, 0, -snL.h / 2 - 32).y})`} onPointerDown={(e) => rotDown(e, sn)} onPointerMove={(e) => rotMove(e, sn)} onPointerUp={() => rotUp(sn)} className="mm-handle" data-testid="mm-rotate-handle">
                            <circle r={18} fill="transparent" />
                            <circle r={8} fill="#fff" stroke="#3e7c63" strokeWidth={2.5} />
                            <path d="M -3.2 0.5 A 3.4 3.4 0 1 1 0 3.6" fill="none" stroke="#3e7c63" strokeWidth={1.6} strokeLinecap="round" />
                          </g>
                        </>
                      )}
                    </>
                  )}
                  {selEdge && geomOf.get(selEdge.id) && (() => {
                    const gm = geomOf.get(selEdge.id)!;
                    return (
                      <g transform={`translate(${gm.g.handle.x},${gm.g.handle.y})`} onPointerDown={(e) => bendDown(e, selEdge)} onPointerMove={(e) => bendMove(e, selEdge)} onPointerUp={() => bendUp(selEdge)} className="mm-handle" data-testid="mm-bend-handle">
                        <circle r={22} fill="transparent" />
                        <circle r={8.5} fill="#fff" stroke="#3e7c63" strokeWidth={3} />
                      </g>
                    );
                  })()}
                  {selBounds && (
                    <rect x={selBounds.minX - 10} y={selBounds.minY - 10} width={selBounds.maxX - selBounds.minX + 20} height={selBounds.maxY - selBounds.minY + 20} rx={12} fill="none" stroke="#3e7c63" strokeWidth={2} strokeDasharray="7 6" opacity={0.7} pointerEvents="none" data-testid="mm-multi-box" />
                  )}
                </g>
                {linkDrag && nById.get(linkDrag.from) && (
                  <line x1={nById.get(linkDrag.from)!.x} y1={nById.get(linkDrag.from)!.y} x2={linkDrag.x} y2={linkDrag.y} stroke="#3e7c63" strokeWidth={3} strokeDasharray="2 8" strokeLinecap="round" />
                )}
                {connectFrom && nById.get(connectFrom) && (
                  <circle cx={nById.get(connectFrom)!.x} cy={nById.get(connectFrom)!.y} r={Math.max(layoutNode(nById.get(connectFrom)!).w, layoutNode(nById.get(connectFrom)!).h) * 0.62} fill="none" stroke="#3e7c63" strokeWidth={3} strokeDasharray="6 8" className="mm-ring" />
                )}
                {liveStroke && (
                  <path
                    d={strokePath(liveStroke)}
                    fill="none"
                    stroke={pen.color}
                    strokeWidth={pen.kind === 'pencil' ? pwLive * 0.8 : pwLive}
                    strokeLinecap={pen.kind === 'marker' ? 'square' : 'round'}
                    strokeLinejoin="round"
                    opacity={(pen.kind === 'marker' ? 0.42 : pen.kind === 'pencil' ? 0.85 : pen.kind === 'water' ? 0.5 : 1) * pen.alpha}
                    pointerEvents="none"
                    data-testid="mm-live-stroke"
                  />
                )}
                {eraserAt && <circle cx={eraserAt.x} cy={eraserAt.y} r={eraserAt.r} fill="rgba(224,122,95,0.12)" stroke="#e07a5f" strokeWidth={1.5 / view.scale} pointerEvents="none" data-testid="mm-eraser" />}
                {marquee && (
                  <rect x={Math.min(marquee.x0, marquee.x1)} y={Math.min(marquee.y0, marquee.y1)} width={Math.abs(marquee.x1 - marquee.x0)} height={Math.abs(marquee.y1 - marquee.y0)} fill="rgba(62,124,99,0.10)" stroke="#3e7c63" strokeWidth={1.5 / view.scale} strokeDasharray={`${6 / view.scale} ${5 / view.scale}`} pointerEvents="none" data-testid="mm-marquee" />
                )}
                {sparks.map((s) => (
                  <circle key={s.id} cx={s.x} cy={s.y} r={26} fill="none" stroke="#3e7c63" strokeWidth={3} className="mm-sparkle" />
                ))}
              </g>
            </SceneProvider>
          </svg>
        </div>

        {fromDiary && (
          <button
            type="button"
            onClick={() => { flush(); backToDiary(); }}
            className="absolute left-3 z-10 px-3.5 py-2 rounded-full text-[13px] font-medium shadow-md hit44"
            style={{ top: 'calc(max(10px, env(safe-area-inset-top)) + 54px)', background: 'var(--color-primary)', color: 'var(--color-surface)' }}
            data-testid="mm-back-diary"
          >
            ← {lang === 'en' ? 'Back to the diary entry' : 'Zurück zum Tagebucheintrag'}
          </button>
        )}

        {!pageMode && <SlipsOnMap mapId={map.id} lang={lang} top={`calc(max(10px, env(safe-area-inset-top)) + ${fromDiary ? 100 : 54}px)`} />}

        {/* top bar */}
        <div className="absolute left-0 right-0 top-0 flex items-center gap-2 px-3" style={{ paddingTop: 'max(10px, env(safe-area-inset-top))' }}>
          <button type="button" onClick={() => { flush(); leave(); }} aria-label={pageMode ? (lang === 'en' ? 'Back to the book' : 'Zurück ins Buch') : fromDiary ? (lang === 'en' ? 'Back to the diary entry' : 'Zurück zum Tagebucheintrag') : T.back} className={ctlBtn} data-testid="mm-back"><ChevronLeft size={20} /></button>
          <input
            value={map.title}
            onChange={(e) => commit((m) => ({ ...m, title: e.target.value }), 'title')}
            placeholder={pageMode ? (lang === 'en' ? 'Page title (optional)' : 'Titel der Seite (optional)') : T.titlePh}
            aria-label={T.titlePh}
            data-testid="mm-title"
            className="flex-1 min-w-0 h-10 rounded-full px-4 text-[15px] outline-none bg-[var(--color-surface)] shadow-[var(--shadow-sm)] text-[var(--color-text)]"
          />
          <PageStar className="!w-10 !h-10 bg-[var(--color-surface)] shadow-[var(--shadow-sm)] hover:!bg-[var(--color-surface)]" />
          <button type="button" onClick={undo} disabled={!hist.current.past.length} aria-label={T.undo} className={ctlBtn} data-testid="mm-undo"><Undo2 size={17} /></button>
          <button type="button" onClick={redo} disabled={!hist.current.future.length} aria-label={T.redo} className={ctlBtn} data-testid="mm-redo"><Redo2 size={17} /></button>
          <button type="button" onClick={() => void takeSnapshot()} aria-label={lang === 'en' ? 'Save snapshot' : 'Momentaufnahme speichern'} title={lang === 'en' ? 'Save snapshot' : 'Momentaufnahme speichern'} className={ctlBtn} data-testid="mm-snapshot"><Camera size={17} /></button>
          <button type="button" onClick={() => setMenuOpen((v) => !v)} aria-label={T.menu} className={ctlBtn} data-testid="mm-menu"><Ellipsis size={19} /></button>
        </div>

        {snapMsg && (
          <div className="absolute left-3 right-3 rounded-[var(--radius-lg)] bg-[var(--color-surface)] shadow-[var(--shadow-md)] px-4 py-2.5 text-[13px] text-[var(--color-text)] z-30" style={{ top: 'calc(max(10px, env(safe-area-inset-top)) + 52px)' }} role="status" data-testid="mm-snapshot-msg">{snapMsg}</div>
        )}
        {menuOpen && (
          <div className="absolute right-3 rounded-[var(--radius-lg)] bg-[var(--color-surface)] shadow-[var(--shadow-md)] py-1.5 min-w-[240px] z-20 max-h-[70vh] overflow-y-auto" style={{ top: 'calc(max(10px, env(safe-area-inset-top)) + 48px)' }} data-testid="mm-menu-list">
            {[
              { id: 'bg', icon: <ImageIcon size={16} />, label: T.background, run: () => setBgOpen(true) },
              { id: 'fit', icon: <Maximize size={16} />, label: T.fit, run: fitAll },
              { id: 'barpos', icon: barPos === 'side' ? <PanelBottom size={16} /> : <PanelLeft size={16} />, label: barPos === 'side' ? (lang === 'en' ? 'Tool menu at the bottom' : 'Werkzeug-Menü unten') : (lang === 'en' ? 'Tool menu at the side' : 'Werkzeug-Menü an der Seite'), run: () => { setBarPos(barPos === 'side' ? 'bottom' : 'side'); setBarOpen(true); } },
              { id: 'anim', icon: animOn ? <Pause size={16} /> : <Play size={16} />, label: animOn ? X.menuAnimOff : X.menuAnimOn, run: () => setAnimOn((v) => !v) },
              { id: 'submap', icon: <FolderTree size={16} />, label: X.menuSubmap, run: () => setSubOpen(true) },
              { id: 'showsubs', icon: <Link2 size={16} />, label: X.menuShowSubs, run: showSubmaps },
              ...(parentMap ? [{ id: 'parent', icon: <Upload size={16} />, label: `${X.menuParent}: ${parentMap.title || '–'}`, run: () => { flush(); navigate(`/entdecken/mindmap/${parentMap.id}`); } }] : []),
              { id: 'versions', icon: <History size={16} />, label: lang === 'en' ? 'Earlier states' : 'Frühere Zustände', run: () => setVersionsOpen(true) },
              { id: 'snap', icon: <Camera size={16} />, label: lang === 'en' ? 'Save snapshot (picture)' : 'Momentaufnahme speichern (Bild)', run: () => void takeSnapshot() },
              { id: 'pdf', icon: <FileDown size={16} />, label: T.pdf, run: () => void print() },
              { id: 'share', icon: <Share2 size={16} />, label: T.share, run: () => void shareLink() },
              { id: 'file', icon: <Download size={16} />, label: T.shareFile, run: () => void shareFile() },
              ...(pageMode ? [{ id: 'layout', icon: <LayoutTemplate size={16} />, label: lang === 'en' ? 'Keep page as a layout' : 'Seite als Layout merken', run: saveAsLayout }] : []),
              { id: 'dup', icon: <Copy size={16} />, label: pageMode ? (lang === 'en' ? 'Copy this page' : 'Seite kopieren') : T.duplicateMap, run: pageMode ? duplicatePage : duplicateMap },
              ...(pageMode ? [] : [{ id: 'archive', icon: <Archive size={16} />, label: X.menuArchive, run: archiveMap }]),
              { id: 'del', icon: <Trash2 size={16} />, label: pageMode ? (lang === 'en' ? 'Delete this page' : 'Seite löschen') : T.deleteMap, run: pageMode ? deletePage : deleteMap, danger: true },
            ].map((it) => (
              <button key={it.id} type="button" onClick={() => { setMenuOpen(false); it.run(); }} className={`w-full flex items-center gap-3 px-4 py-2.5 text-[14px] text-left ${'danger' in it && it.danger ? 'text-[var(--color-danger)]' : 'text-[var(--color-text)]'}`} data-testid={`mm-menu-${it.id}`}>
                {it.icon}
                {it.label}
              </button>
            ))}
          </div>
        )}

        {/* zoom */}
        <div className="absolute right-3 flex flex-col gap-2" style={{ top: 'calc(max(10px, env(safe-area-inset-top)) + 58px)' }}>
          <button type="button" onClick={() => cam.zoomAt(1.5)} aria-label={T.zoomIn} className={ctlBtn} data-testid="mm-zoom-in"><Plus size={18} /></button>
          <button type="button" onClick={cycleZoom} aria-label={lang === 'en' ? 'Zoom: switch between whole page, 100 % and 200 %' : 'Zoom: zwischen ganzer Seite, 100 % und 200 % wechseln'} className={`${ctlBtn} !text-[11px] tabular-nums`} data-testid="mm-zoom-cycle">{Math.round(view.scale * 100)}%</button>
          <button type="button" onClick={() => cam.zoomAt(1 / 1.5)} aria-label={T.zoomOut} className={ctlBtn} data-testid="mm-zoom-out"><Minus size={18} /></button>
          <button type="button" onClick={fitAll} aria-label={T.fit} className={ctlBtn} data-testid="mm-zoom-fit"><Maximize size={16} /></button>
        </div>

        {lockedCount > 0 && !textEdit && (
          <button type="button" onClick={() => { setLayersOpen(true); setStyleOpen(false); setBarOpen(true); }} className="absolute left-3 z-10 px-3.5 py-2 rounded-full text-[13px] shadow-md hit44 flex items-center gap-1.5" style={{ top: `calc(max(10px, env(safe-area-inset-top)) + ${fromDiary ? 100 : 54}px)`, background: 'var(--color-surface)', color: 'var(--color-text)', border: '1px solid var(--color-border-strong)' }} data-testid="mm-locked-chip">
            <Lock size={14} /> {lang === 'en' ? `${lockedCount} fixed – release` : `${lockedCount} fixiert – lösen`}
          </button>
        )}

        {/* text sheet on top – the keyboard never covers it */}
        {textEdit && textTarget && (
          <div className="absolute left-3 right-3 rounded-[var(--radius-lg)] bg-[var(--color-surface)] shadow-[var(--shadow-md)] p-3 flex flex-col gap-2.5 z-20 max-h-[70vh] overflow-y-auto" style={{ top: 'calc(max(10px, env(safe-area-inset-top)) + 54px)' }} data-testid="mm-text-sheet">
            <div className="flex items-end gap-2">
            {textEdit.kind === 'node' ? (
              <textarea
                autoFocus
                rows={4}
                value={textValue}
                onChange={(e) => patchNode(textEdit.id, { text: e.target.value }, `text:${textEdit.id}`)}
                onFocus={(e) => e.currentTarget.select()}
                placeholder={T.newText}
                data-testid="mm-text-input"
                className="flex-1 resize-y min-h-[96px] rounded-[var(--radius-md)] border border-[var(--color-border-strong)] bg-[var(--color-bg)] px-3 py-2 text-[15px] outline-none"
              />
            ) : (
              <input
                autoFocus
                value={textValue}
                onChange={(e) => patchEdge(textEdit.id, { label: e.target.value || undefined }, `label:${textEdit.id}`)}
                onKeyDown={(e) => e.key === 'Enter' && setTextEdit(null)}
                placeholder={T.newLabel}
                data-testid="mm-label-input"
                className="flex-1 rounded-[var(--radius-md)] border border-[var(--color-border-strong)] bg-[var(--color-bg)] px-3 py-2.5 text-[15px] outline-none"
              />
            )}
            <button type="button" onClick={() => setTextEdit(null)} className="h-10 px-4 rounded-full text-[14px] text-white flex items-center gap-1" style={{ background: 'var(--color-primary)' }} data-testid="mm-text-done"><Check size={16} />{T.textDone}</button>
            </div>
            {textEdit.kind === 'node' && (() => {
              const tn = textTarget as MMNode;
              if (['image', 'sticker', 'doodle', 'frame', 'maplink', 'draw'].includes(tn.shape) || isBlock(tn)) return null;
              const al = tn.ta ?? 'c';
              const alBtn = (v: 'l' | 'c' | 'r', icon: React.ReactNode, label: string) => (
                <button key={v} type="button" onClick={() => patchNode(tn.id, { ta: v === 'c' ? undefined : v })} aria-pressed={al === v} aria-label={label} title={label} data-testid={`mm-align-${v}`} className="w-11 h-11 rounded-full flex items-center justify-center border" style={al === v ? { background: 'var(--color-primary)', borderColor: 'var(--color-primary)', color: '#fff' } : { borderColor: 'var(--color-border-strong)', color: 'var(--color-text)' }}>{icon}</button>
              );
              const wide = tn.tw ?? 0;
              return (
                <div className="flex flex-col gap-2" data-testid="mm-text-format">
                  <div className="flex items-center gap-2">
                    {alBtn('l', <AlignLeft size={19} />, lang === 'en' ? 'Left' : 'Linksbündig')}
                    {alBtn('c', <AlignCenter size={19} />, lang === 'en' ? 'Centred' : 'Zentriert')}
                    {alBtn('r', <AlignRight size={19} />, lang === 'en' ? 'Right' : 'Rechtsbündig')}
                    <span className="flex-1" />
                    <button type="button" onClick={() => patchNode(tn.id, { tw: undefined })} aria-pressed={!wide} data-testid="mm-tw-auto" className="px-3.5 h-11 rounded-full text-[13px] border" style={!wide ? { background: 'var(--color-primary-soft)', borderColor: 'var(--color-primary)', color: 'var(--color-text)' } : { borderColor: 'var(--color-border-strong)', color: 'var(--color-text-muted)' }}>{lang === 'en' ? 'Width: auto' : 'Breite: automatisch'}</button>
                  </div>
                  <label className="flex items-center gap-3 text-[12.5px] text-[var(--color-text-muted)]">
                    <span className="w-24 shrink-0">{lang === 'en' ? 'Line width' : 'Zeilenbreite'}</span>
                    <input type="range" min={80} max={740} step={10} value={wide || 240} onChange={(e) => patchNode(tn.id, { tw: Number(e.target.value) }, `tw:${tn.id}`)} className="flex-1" style={{ accentColor: "var(--color-primary)" }} data-testid="mm-tw" aria-label={lang === 'en' ? 'Line width' : 'Zeilenbreite'} />
                  </label>
                </div>
              );
            })()}
          </div>
        )}

        {/* empty hint */}
        {map.nodes.length === 0 && !textEdit && !drawing && (
          <p className="absolute left-1/2 -translate-x-1/2 text-center text-[13.5px] px-6 max-w-[320px] leading-relaxed pointer-events-none" style={{ top: '42%', color: dark ? '#cfd3d6' : '#6b665c' }} data-testid="mm-empty-hint">{T.emptyHint}</p>
        )}
        {tool === 'connect' && (
          <p className="absolute left-1/2 -translate-x-1/2 text-[13px] px-4 py-2 rounded-full bg-[var(--color-surface)] shadow-[var(--shadow-sm)] text-[var(--color-text)]" style={{ top: 'calc(max(10px, env(safe-area-inset-top)) + 56px)' }} data-testid="mm-connect-hint">
            {connectFrom ? T.connectHint2 : T.connectHint}
          </p>
        )}
        {(tool === 'multi' || drawing) && !textEdit && (
          <p className="absolute left-1/2 -translate-x-1/2 text-[12.5px] px-4 py-2 rounded-full bg-[var(--color-surface)] shadow-[var(--shadow-sm)] text-[var(--color-text)] max-w-[88vw] text-center" style={{ top: 'calc(max(10px, env(safe-area-inset-top)) + 56px)' }} data-testid="mm-tool-hint" data-hint>
            {drawing ? (pen.erase ? X.eraseHint : X.penHint) : X.multiHint}
          </p>
        )}
        {!pageMode && selNode && !multiSel && !drawing && !textEdit && !layersOpen && (
          <MemoWindow key={selNode.id} node={selNode} lang={lang} top="calc(max(10px, env(safe-area-inset-top)) + 214px)" onChange={(memo) => patchNode(selNode.id, { memo }, `memo:${selNode.id}`)} />
        )}
        {toast && <p className="absolute left-1/2 -translate-x-1/2 bottom-28 text-[13px] px-4 py-2 rounded-full bg-[var(--color-text)] text-[var(--color-bg)] shadow-[var(--shadow-md)] z-10" role="status">{toast}</p>}

        {/* bottom: calm by default, tools only for what is selected. The tool row can be folded away and can sit at the bottom or at the side. */}
        {!barOpen && (
          <button type="button" onClick={() => setBarOpen(true)} aria-label={lang === 'en' ? 'Show tools' : 'Werkzeuge zeigen'} className={`absolute z-10 flex items-center justify-center bg-[var(--color-surface)] text-[var(--color-text-muted)] shadow-[var(--shadow-md)] ${barPos === 'side' ? 'left-0 top-1/2 -translate-y-1/2 w-6 h-16 rounded-r-2xl' : 'left-1/2 -translate-x-1/2 bottom-0 w-16 rounded-t-2xl'}`} style={barPos === 'bottom' ? { height: 'calc(26px + env(safe-area-inset-bottom))', paddingBottom: 'env(safe-area-inset-bottom)' } : undefined} data-testid="mm-bar-show">{barPos === 'side' ? <ChevronRight size={18} /> : <ChevronUp size={18} />}</button>
        )}
        {barOpen && (barPos === 'bottom' || drawing || panelsOn) && (
        <div className="absolute left-0 right-0 bottom-0 bg-[var(--color-surface)] rounded-t-[22px] shadow-[0_-4px_18px_rgba(0,0,0,0.08)]" style={{ paddingBottom: 'max(10px, env(safe-area-inset-bottom))' }} data-testid="mm-bottom">
          {barPos === 'bottom' && (
            <button type="button" onClick={() => setBarOpen(false)} aria-label={lang === 'en' ? 'Fold tools away' : 'Werkzeuge einklappen'} className="absolute left-1/2 -translate-x-1/2 -top-5 w-16 h-5 rounded-t-2xl bg-[var(--color-surface)] text-[var(--color-text-muted)] flex items-center justify-center shadow-[0_-4px_10px_rgba(0,0,0,0.06)]" data-testid="mm-bar-hide"><ChevronDown size={17} /></button>
          )}
          {layersOpen && !drawing && (
            <div className="px-4 pt-3 max-h-[46vh] overflow-y-auto">
              <LayersPanel
                nodes={map.nodes}
                selIds={selIds}
                lang={lang}
                onSelect={(nid) => selectNodes([nid], true)}
                onReorder={(ids) => commit((m) => ({ ...m, nodes: reorderZ(m.nodes, ids) }))}
                onToggleLock={(nid) => patchNode(nid, { lock: undefined })}
                onClose={() => setLayersOpen(false)}
              />
            </div>
          )}
          {moreOn && (
            <div className="px-4 pt-3 max-h-[34vh] overflow-y-auto" data-testid="mm-more-sheet">
              <div className="grid grid-cols-2 gap-2">
                {!sel && tool !== 'multi' && (<>
                  {moreChip('mm-add-frame', <SquareDashed size={18} />, T.addFrame, addFrame)}
                  {moreChip('mm-draw', <PenLine size={18} />, X.pen, () => { setTool('draw'); setConnectFrom(null); })}
                  {moreChip('mm-layers-btn', <Layers size={18} />, lang === 'en' ? 'Layers' : 'Ebenen', () => { setLayersOpen(true); setStyleOpen(false); })}
                  {moreChip('mm-versions-btn', <History size={18} />, lang === 'en' ? 'Saved states' : 'Zustände', () => setVersionsOpen(true))}
                </>)}
                {selNode && !multiSel && (<>
                  {moreChip('mm-copy', <Copy size={18} />, X.copy, doCopy)}
                  {moreChip('mm-duplicate', <CopyPlus size={18} />, T.duplicate, duplicateSelected)}
                  {moreChip('mm-layers-btn', <Layers size={18} />, lang === 'en' ? 'Layers' : 'Ebenen', () => { setLayersOpen(true); setStyleOpen(false); })}
                  {moreChip('mm-multi-from', <BoxSelect size={18} />, X.moreSelect, () => setTool('multi'))}
                  {selNode.shape !== 'frame' && selNode.shape !== 'draw' && map.edges.some((e) => e.from === selNode.id) && moreChip('mm-select-below', <CornerDownRight size={18} />, lang === 'en' ? 'Select all below' : 'Alles darunter', () => selectBelow(selNode.id))}
                  {moreChip('mm-to-newmap', <FolderTree size={18} />, X.toNewMap, () => { setNewMapRemove(false); setNewMapOpen(true); })}
                </>)}
                {selNode && multiSel && (<>
                  {moreChip('mm-copy', <Copy size={18} />, X.copy, doCopy)}
                  {moreChip('mm-cut', <Scissors size={18} />, X.cut, doCut)}
                  {moreChip('mm-duplicate', <CopyPlus size={18} />, T.duplicate, duplicateSelected)}
                  {moreChip('mm-layers-btn', <Layers size={18} />, lang === 'en' ? 'Layers' : 'Ebenen', () => { setLayersOpen(true); setStyleOpen(false); })}
                  {moreChip('mm-group', <Users size={18} />, grouped ? X.ungroup : X.group, toggleGroup, { active: grouped })}
                  {moreChip('mm-to-newmap', <FolderTree size={18} />, X.toNewMap, () => { setNewMapRemove(false); setNewMapOpen(true); })}
                </>)}
              </div>
            </div>
          )}
          {quickOn && selNode && (
            <div className="px-4 pt-3 max-h-[34vh] overflow-y-auto">
              <QuickSheet node={selNode} count={count} lang={lang} onChange={patchSelected} onSubtree={() => colorSubtree(selNode.id, selNode.color)} onOpenStyle={() => { setQuickOpen(false); setStyleOpen(true); setTab('color'); }} />
            </div>
          )}
          {(selNode || selEdge) && styleOpen && !drawing && !layersOpen && (
            <div className="px-4 pt-3 max-h-[42vh] overflow-y-auto">
              {selNode && <NodeStyleSheet node={selNode} count={count} tab={tab} setTab={setTab} onChange={patchSelected} actions={actions} T={T} X={X} lang={lang} reduceMotion={settings.reduceMotion} />}
              {selEdge && (
                <EdgeStyleSheet
                  edge={selEdge}
                  onChange={(p) => patchEdge(selEdge.id, p, `estyle:${selEdge.id}`)}
                  onLabel={() => setTextEdit({ kind: 'edge', id: selEdge.id })}
                  onReverse={() => patchEdge(selEdge.id, { from: selEdge.to, to: selEdge.from })}
                  onRemove={() => removeSelected()}
                  T={T}
                  lang={lang}
                />
              )}
            </div>
          )}
          {drawing ? (
            <PenBar pen={pen} setPen={setPen} onDone={() => setTool('select')} onUndo={undo} canUndo={hist.current.past.length > 0} X={X} lang={lang} />
          ) : barPos === 'bottom' ? (
            <div className="overflow-x-auto" data-testid="mm-bar-scroll">
              <div className="flex items-center justify-around px-2 pt-1.5 w-max min-w-full">
                {barButtons}
              </div>
            </div>
          ) : null}
        </div>
        )}
        {barOpen && barPos === 'side' && !drawing && (
          <div className="absolute left-0 z-10 flex flex-col bg-[var(--color-surface)] rounded-r-[20px] shadow-[var(--shadow-md)] w-[68px]" style={{ top: 'calc(max(10px, env(safe-area-inset-top)) + 58px)', bottom: panelsOn ? '48vh' : 'max(14px, env(safe-area-inset-bottom))' }} data-testid="mm-side">
            <button type="button" onClick={() => setBarOpen(false)} aria-label={lang === 'en' ? 'Fold tools away' : 'Werkzeuge einklappen'} className="shrink-0 h-8 flex items-center justify-center text-[var(--color-text-muted)]" data-testid="mm-bar-hide"><ChevronLeft size={18} /></button>
            <div className="flex-1 min-h-0 overflow-y-auto" data-testid="mm-bar-scroll">
              <div className="flex flex-col items-center gap-1 px-1 pb-2">
                {barButtons}
              </div>
            </div>
          </div>
        )}
      </div>

      <MindmapAddSheet
        open={insertOpen}
        onClose={() => { setInsertOpen(false); setAddCtx(null); }}
        lang={lang}
        X={X}
        parentName={addCtx?.parent ? (byId.get(addCtx.parent)?.text?.trim().slice(0, 28) || (lang === 'en' ? 'this element' : 'diesem Element')) : undefined}
        copyStyle={copyStyle}
        setCopyStyle={setCopyStyle}
        onPlace={place}
        onPhoto={() => photoInput.current?.click()}
        onDoodle={() => { setInsertOpen(false); setDoodleOpen(true); }}
        onDraw={(kind) => { setInsertOpen(false); setAddCtx(null); setPen((p) => ({ ...p, kind, erase: false, sw: kind === 'water' ? Math.max(p.sw, 40) : Math.min(p.sw, 24), behind: false })); setTool('draw'); setConnectFrom(null); clearSelection(); }}
        onMapLink={() => { setInsertOpen(false); setMapPickOpen(true); }}
        onPasteButton={() => void pasteFromClipboard()}
        clipCount={clipNow?.nodes.length ?? 0}
        onPasteClip={() => pasteClip()}
        pasting={pasting}
        scrap={pageMode ? { stickers: myStickers, onSticker: insertSticker, onDeleteSticker: (id) => { scrapStickersRepo.remove(id); setMyStickers(scrapStickersRepo.getAll()); } } : undefined}
      />
      <MindmapBlockEditor node={blockEdit ? byId.get(blockEdit) : undefined} lang={lang} onClose={() => setBlockEdit(null)} onPatch={(patch) => blockEdit && patchNode(blockEdit, patch, `block:${blockEdit}`)} />
      <VersionsModal
        open={versionsOpen}
        onClose={() => setVersionsOpen(false)}
        mapId={map.id}
        lang={lang}
        onSave={(name) => saveVersion(versionMap(mapRef.current), name, 'manual').ok}
        onRestore={restoreVersion}
        onCopy={copyVersion}
      />
      <DoodlePickerModal open={doodleOpen} onClose={() => setDoodleOpen(false)} onPick={addDoodle} X={X} lang={lang} />
      <MapPickModal
        open={mapPickOpen}
        onClose={() => setMapPickOpen(false)}
        maps={mapPickOpen ? mindmapRepo.getAll().filter((m) => m.id !== map.id && !m.archived).sort((a, b) => a.title.localeCompare(b.title)) : []}
        onPick={(m) => { setMapPickOpen(false); addMapLink(m); }}
        X={X}
        title={X.pickMap}
      />
      {subOpen && <NameModal key="sub" open onClose={() => setSubOpen(false)} title={X.submapTitle} label={X.submapName} initial="" cta={X.submapCreate} onSubmit={createSubmap} testId="mm-submap" />}
      {newMapOpen && (
        <NameModal key="newmap" open onClose={() => setNewMapOpen(false)} title={X.newMapTitle} label={X.newMapName} initial={selNode?.text?.trim().slice(0, 40) || ''} cta={X.newMapOpen} onSubmit={(name) => createFromSelection(name, true)} testId="mm-newmap">
          <label className="flex items-center gap-2 text-[13.5px] text-[var(--color-text)]">
            <input type="checkbox" checked={newMapRemove} onChange={(e) => setNewMapRemove(e.target.checked)} data-testid="mm-newmap-remove" />
            {X.newMapRemove}
          </label>
          <label className="flex items-center gap-2 text-[13.5px] text-[var(--color-text)]">
            <input type="checkbox" checked={newMapSub} onChange={(e) => setNewMapSub(e.target.checked)} data-testid="mm-newmap-sub" />
            {X.newMapAsSub}
          </label>
          <button type="button" onClick={() => { const el = document.querySelector<HTMLInputElement>('[data-testid="mm-newmap-name"]'); createFromSelection(el?.value.trim() ?? '', false); }} className="px-4 py-3 rounded-full text-[14px] border border-[var(--color-border-strong)] text-[var(--color-text)]" data-testid="mm-newmap-stay">
            {X.newMapStay}
          </button>
        </NameModal>
      )}
      <Modal open={pasteChoice !== null} onClose={() => setPasteChoice(null)} title={T.pasteLines}>
        <div className="flex flex-col gap-2.5" data-testid="mm-paste-choice">
          <button type="button" className="px-4 py-3 rounded-full text-[14px] text-white" style={{ background: 'var(--color-primary)' }} onClick={() => { addPastedText(pasteChoice ?? '', true); setPasteChoice(null); }} data-testid="mm-paste-many">{T.pasteMany}</button>
          <button type="button" className="px-4 py-3 rounded-full text-[14px] border border-[var(--color-border-strong)] text-[var(--color-text)]" onClick={() => { addPastedText(pasteChoice ?? '', false); setPasteChoice(null); }} data-testid="mm-paste-one">{T.pasteOne}</button>
        </div>
      </Modal>
      <input ref={photoInput} type="file" accept="image/*" multiple className="hidden" data-testid="mm-photo-input" onChange={(e) => { const fs = Array.from(e.target.files ?? []); e.target.value = ''; setInsertOpen(false); if (fs.length) void addPhotos(fs); }} />

      <input ref={bgPhotoInput} type="file" accept="image/*" className="hidden" data-testid="mm-bgimg-input" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void resizeImageFile(f, 1600, 0.78).then((url) => commit((m) => ({ ...m, bg: { ...m.bg, img: url, imgDim: m.bg.imgDim ?? 0.35 } }))).catch(() => {}); }} />
      <Modal open={bgOpen} onClose={() => setBgOpen(false)} title={T.background}>
        <div className="flex flex-col gap-4" data-testid="mm-bg-modal">
          {pageMode && (
            <div>
              <p className="text-[12.5px] text-[var(--color-text-muted)] mb-1.5">{lang === 'en' ? 'Paper' : 'Papier'}</p>
              <div className="flex gap-2 flex-wrap" data-testid="mm-papers">
                {PAPERS.map((pp) => (
                  <button key={pp.id} type="button" onClick={() => commit((m) => ({ ...m, bg: { ...m.bg, kind: pp.kind, tone: pp.tone, aged: pp.aged, img: undefined } }))} className="px-4 py-2 rounded-full text-[13.5px] border border-[var(--color-border-strong)] text-[var(--color-text)]" data-testid={`mm-paper-${pp.id}`}>
                    {lang === 'en' ? pp.en : pp.de}
                  </button>
                ))}
              </div>
              <label className="flex items-center gap-2.5 mt-3 text-[14px] text-[var(--color-text)]">
                <input type="checkbox" checked={!!map.bg.aged} onChange={(e) => commit((m) => ({ ...m, bg: { ...m.bg, aged: e.target.checked } }))} data-testid="mm-aged" />
                {lang === 'en' ? 'Vintage look (aged edges, grain)' : 'Vintage-Look (gealterte Ränder, Körnung)'}
              </label>
            </div>
          )}
          <div>
            <p className="text-[12.5px] text-[var(--color-text-muted)] mb-1.5">{X.bgPattern}</p>
            <div className="flex gap-2 flex-wrap">
              {BG_KINDS.map((k) => (
                <button key={k.id} type="button" onClick={() => commit((m) => ({ ...m, bg: { ...m.bg, kind: k.id } }))} className={`px-4 py-2 rounded-full text-[13.5px] border ${map.bg.kind === k.id ? 'text-white border-transparent' : 'text-[var(--color-text)] border-[var(--color-border-strong)]'}`} style={map.bg.kind === k.id ? { background: 'var(--color-primary)' } : undefined} data-testid={`mm-bgkind-${k.id}`}>{lang === 'en' ? k.en : k.de}</button>
              ))}
            </div>
          </div>
          <div>
            <p className="text-[12.5px] text-[var(--color-text-muted)] mb-1.5">{T.bgTone}</p>
            <div className="flex gap-2.5 flex-wrap items-center">
              {BG_TONES.map((t) => (
                <button key={t.id} type="button" onClick={() => commit((m) => ({ ...m, bg: { ...m.bg, tone: t.id } }))} aria-label={lang === 'en' ? t.en : t.de} className="w-11 h-11 rounded-full" style={{ background: t.css ?? t.color, border: `2px solid ${mixHex(t.color, '#000000', 0.18)}`, outline: map.bg.tone === t.id ? '3px solid var(--color-primary)' : 'none', outlineOffset: 2 }} data-testid={`mm-bgtone-${t.id}`} />
              ))}
              <label className="relative w-10 h-10 rounded-full overflow-hidden cursor-pointer" style={{ background: HEX_TONE.test(map.bg.tone) ? map.bg.tone : 'conic-gradient(#e8a83d, #6fbf73, #4a8f9e, #9a7bc4, #d9778a, #e8a83d)', outline: HEX_TONE.test(map.bg.tone) ? '3px solid var(--color-primary)' : 'none', outlineOffset: 2 }} title={X.bgCustom}>
                <input type="color" value={HEX_TONE.test(map.bg.tone) ? map.bg.tone : '#fbf8f1'} onChange={(e) => commit((m) => ({ ...m, bg: { ...m.bg, tone: e.target.value } }), 'bgcolor')} className="absolute inset-0 opacity-0 cursor-pointer" aria-label={X.bgCustom} data-testid="mm-bgtone-custom" />
              </label>
            </div>
          </div>
          <div>
            <p className="text-[12.5px] text-[var(--color-text-muted)] mb-1.5">{lang === 'en' ? 'Own photo as background' : 'Eigenes Foto als Hintergrund'}</p>
            <div className="flex gap-2 flex-wrap items-center">
              <button type="button" onClick={() => bgPhotoInput.current?.click()} className="px-4 py-2 rounded-full text-[13.5px] border border-[var(--color-border-strong)] text-[var(--color-text)] flex items-center gap-1.5 hit44" data-testid="mm-bgimg-pick">
                <ImageIcon size={15} /> {map.bg.img ? (lang === 'en' ? 'Change photo' : 'Foto ändern') : (lang === 'en' ? 'Choose a photo' : 'Foto wählen')}
              </button>
              {map.bg.img && (
                <button type="button" onClick={() => commit((m) => ({ ...m, bg: { kind: m.bg.kind, tone: m.bg.tone } }))} className="px-4 py-2 rounded-full text-[13.5px] border border-[var(--color-border-strong)] text-[var(--color-text-muted)] hit44" data-testid="mm-bgimg-remove">
                  {lang === 'en' ? 'Remove photo' : 'Foto entfernen'}
                </button>
              )}
            </div>
            {map.bg.img && (
              <div className="mt-3">
                <p className="text-[12.5px] text-[var(--color-text-muted)] mb-1.5">{lang === 'en' ? 'Photo strength (calmer = easier to read)' : 'Stärke des Fotos (ruhiger = besser lesbar)'}</p>
                <div className="flex gap-2 flex-wrap">
                  {([[0, lang === 'en' ? 'Full' : 'Voll'], [0.35, lang === 'en' ? 'Soft' : 'Weich'], [0.65, lang === 'en' ? 'Calm' : 'Ruhig']] as [number, string][]).map(([v, label]) => (
                    <button key={v} type="button" onClick={() => commit((m) => ({ ...m, bg: { ...m.bg, imgDim: v } }))} className={`px-4 py-2 rounded-full text-[13.5px] border ${(map.bg.imgDim ?? 0) === v ? 'text-white border-transparent' : 'text-[var(--color-text)] border-[var(--color-border-strong)]'}`} style={(map.bg.imgDim ?? 0) === v ? { background: 'var(--color-primary)' } : undefined} data-testid={`mm-bgimg-dim-${v}`}>{label}</button>
                  ))}
                </div>
              </div>
            )}
            <p className="text-[11.5px] text-[var(--color-text-faint)] mt-2">{lang === 'en' ? 'The photo stays on this device. It is not part of share links or shared files.' : 'Das Foto bleibt auf diesem Gerät. Es ist nicht in Links oder geteilten Dateien enthalten.'}</p>
          </div>
        </div>
      </Modal>

      {printing && <MindmapPrintView map={map} lang={lang} images={printImages} />}
    </MapPhotosContext.Provider>
    </MapColorsContext.Provider>
  );
}

/** a frame only reacts on its border and title bar, so you can still pan across its inside */
function FrameHit({ node }: { node: MMNode }) {
  const L = layoutNode(node);
  return (
    <g>
      <rect x={-L.w / 2 + node.x} y={-L.h / 2 + node.y} width={L.w} height={Math.min(L.h, L.fs * 3)} fill="transparent" />
      <rect x={-L.w / 2 + node.x} y={-L.h / 2 + node.y} width={L.w} height={L.h} fill="none" stroke="transparent" strokeWidth={24} pointerEvents="stroke" />
    </g>
  );
}

void MapItems;
void tabsFor;
