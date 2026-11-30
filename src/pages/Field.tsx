import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Camera, CheckCircle2 } from 'lucide-react';
import { useLookups, useStore } from '../data/store';
import { ReadinessPill, RentalPill } from '../components/ui';
import { readinessMeta } from '../lib/meta';
import { fmtShortDate } from '../lib/format';
import type { Readiness } from '../data/types';

const quickReasons: Record<Exclude<Readiness, 'ready'>, string[]> = {
  advisory: ['Inspection due soon', 'Service due soon', 'Minor cosmetic damage'],
  review: ['Hydraulic leak', 'Fault code', 'Won’t start reliably', 'Damage on return'],
  oos: ['Failed inspection', 'Awaiting parts', 'Safety device inoperative', 'Major damage'],
};

interface DetectorLike {
  detect: (src: CanvasImageSource) => Promise<{ rawValue: string }[]>;
}

export function Field() {
  const { state, dispatch } = useStore();
  const { branch } = useLookups();
  const [code, setCode] = useState('');
  const [assetId, setAssetId] = useState<string | null>(null);
  const [choice, setChoice] = useState<Readiness | null>(null);
  const [note, setNote] = useState('');
  const [done, setDone] = useState<string | null>(null);
  const [scanning, setScanning] = useState(false);
  const [notFound, setNotFound] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const asset = assetId ? state.assets.find((a) => a.id === assetId) : undefined;
  const canScan = typeof window !== 'undefined' && 'BarcodeDetector' in window;

  const lookup = (raw: string) => {
    const s = raw.trim().toUpperCase();
    const hit = state.assets.find((a) => a.assetNo.toUpperCase() === s || a.serial.toUpperCase() === s);
    setNotFound(!hit);
    if (hit) {
      setAssetId(hit.id);
      setChoice(null);
      setNote('');
      setDone(null);
    }
  };

  const reset = () => {
    setAssetId(null);
    setCode('');
    setChoice(null);
    setNote('');
    setTimeout(() => inputRef.current?.focus(), 0);
  };

  const submit = () => {
    if (!asset || !choice) return;
    dispatch({ type: 'setReadiness', assetId: asset.id, readiness: choice, note: note.trim() });
    setDone(`${asset.assetNo} set to ${readinessMeta[choice].label}`);
    reset();
  };

  return (
    <div className="field-app">
      <div className="field-head">
        <h1>Field Check</h1>
        <p className="muted">Scan or enter an asset to update its readiness.</p>
      </div>

      {done && (
        <div className="banner banner-green">
          <CheckCircle2 size={16} /> {done}
        </div>
      )}

      {!asset && (
        <div className="field-card">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              lookup(code);
            }}
            className="field-lookup"
          >
            <input
              ref={inputRef}
              className="input lg mono"
              placeholder="Asset # or serial"
              value={code}
              onChange={(e) => {
                setCode(e.target.value);
                setNotFound(false);
              }}
              autoCapitalize="characters"
              autoFocus
            />
            <button className="btn primary lg" type="submit" disabled={!code.trim()}>
              Open
            </button>
          </form>
          {canScan && (
            <button className="btn lg block" onClick={() => setScanning(true)}>
              <Camera size={16} /> Scan QR tag
            </button>
          )}
          {notFound && <p className="t-red small">No asset found for “{code}”.</p>}
          <div className="field-recent">
            <span className="muted small">Try:</span>
            {state.assets.slice(0, 4).map((a) => (
              <button key={a.id} className="chip mono" onClick={() => lookup(a.assetNo)}>
                {a.assetNo}
              </button>
            ))}
          </div>
        </div>
      )}

      {asset && (
        <div className="field-card">
          <div className="field-asset">
            <div>
              <div className="mono strong lg-text">{asset.assetNo}</div>
              <div className="muted">
                {asset.type} · {asset.make} {asset.model}
              </div>
              <div className="muted small">
                {branch.get(asset.branchId)?.name} · {asset.location}
              </div>
            </div>
            <div className="field-asset-pills">
              <ReadinessPill value={asset.readiness} short />
              <RentalPill value={asset.rentalStatus} />
            </div>
          </div>
          {asset.readinessNote && <div className="field-note">{asset.readinessNote}</div>}
          {asset.reservations[0] && <div className="muted small">Next reservation {fmtShortDate(asset.reservations[0].start)}</div>}

          <div className="field-choices">
            {(['ready', 'advisory', 'review', 'oos'] as Readiness[]).map((r) => (
              <button key={r} className={choice === r ? `choice choice-${readinessMeta[r].tone} on` : `choice choice-${readinessMeta[r].tone}`} onClick={() => setChoice(r)}>
                <i className={`sw sw-${readinessMeta[r].tone}`} />
                {readinessMeta[r].label}
              </button>
            ))}
          </div>

          {choice && choice !== 'ready' && (
            <div className="field-reasons">
              {quickReasons[choice].map((q) => (
                <button key={q} className={note === q ? 'chip on' : 'chip'} onClick={() => setNote(q)}>
                  {q}
                </button>
              ))}
            </div>
          )}

          {choice && (
            <textarea className="input" rows={2} placeholder="Note (optional for Ready)" value={note} onChange={(e) => setNote(e.target.value)} />
          )}

          <div className="field-actions">
            <button className="btn lg" onClick={reset}>
              Cancel
            </button>
            <button className="btn primary lg" disabled={!choice || (choice !== 'ready' && !note.trim())} onClick={submit}>
              Submit
            </button>
          </div>
          <Link to={`/assets/${asset.id}`} className="link-sm center">
            Open full asset record
          </Link>
        </div>
      )}

      {scanning && (
        <Scanner
          onClose={() => setScanning(false)}
          onResult={(v) => {
            setScanning(false);
            setCode(v);
            lookup(v);
          }}
        />
      )}
    </div>
  );
}

function Scanner({ onClose, onResult }: { onClose: () => void; onResult: (v: string) => void }) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [err, setErr] = useState('');

  useEffect(() => {
    let stream: MediaStream | null = null;
    let raf = 0;
    let stopped = false;
    const Detector = (window as unknown as { BarcodeDetector: new (o: object) => DetectorLike }).BarcodeDetector;
    const detector = new Detector({ formats: ['qr_code', 'code_128', 'code_39'] });
    navigator.mediaDevices
      .getUserMedia({ video: { facingMode: 'environment' } })
      .then((s) => {
        stream = s;
        const v = videoRef.current!;
        v.srcObject = s;
        v.play();
        const tick = async () => {
          if (stopped) return;
          try {
            const codes = await detector.detect(v);
            if (codes[0]?.rawValue) {
              onResult(codes[0].rawValue);
              return;
            }
          } catch {
            /* frame not ready */
          }
          raf = requestAnimationFrame(tick);
        };
        tick();
      })
      .catch(() => setErr('Camera unavailable. Enter the asset number instead.'));
    return () => {
      stopped = true;
      cancelAnimationFrame(raf);
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, [onResult]);

  return (
    <div className="scanner" onClick={onClose}>
      {err ? <p>{err}</p> : <video ref={videoRef} playsInline muted />}
      <button className="btn">Close</button>
    </div>
  );
}
