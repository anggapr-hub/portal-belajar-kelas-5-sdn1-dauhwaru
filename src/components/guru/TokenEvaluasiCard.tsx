import React, { useEffect, useState } from 'react';
import { Check, Copy, KeyRound, Lock, RefreshCw, Save, Unlock } from 'lucide-react';
import {
  gasPost,
  generateRandomToken,
  parseTokenConfig,
  serializeTokenConfig,
} from '../../services/gasApi';
import { JenisTes, PengaturanData } from '../../types';

interface TokenEvaluasiCardProps {
  pengaturan: PengaturanData;
  keamananKetat?: boolean;
  tampilkanKunci?: boolean;
  kktp?: number;
  onRefreshData: () => Promise<void>;
  onNotify: (type: 'success' | 'error' | 'info' | 'warning', title: string, description?: string) => void;
}

const JENIS_LIST: Array<{ id: JenisTes; label: string }> = [
  { id: 'UH', label: 'UH' },
  { id: 'STS', label: 'STS' },
  { id: 'SAS', label: 'SAS' },
  { id: 'SAT', label: 'SAT' },
];

const DRAFT_STORAGE_KEY = 'portal_k5_token_draft_v1';

export const TokenEvaluasiCard: React.FC<TokenEvaluasiCardProps> = ({
  pengaturan,
  keamananKetat,
  tampilkanKunci,
  kktp,
  onRefreshData,
  onNotify,
}) => {
  const [active, setActive] = useState<boolean>(false);
  const [mode, setMode] = useState<'bersama' | 'per_jenis'>('bersama');
  const [selectedJenis, setSelectedJenis] = useState<JenisTes>('UH');
  const [sharedToken, setSharedToken] = useState<string>('');
  const [perJenis, setPerJenis] = useState<Record<JenisTes, string>>({
    UH: '',
    STS: '',
    SAS: '',
    SAT: '',
  });
  const [saving, setSaving] = useState(false);
  const [copied, setCopied] = useState(false);

  // Sync from server pengaturan while keeping local draft when token is turned off
  useEffect(() => {
    const parsed = parseTokenConfig(pengaturan);
    setActive(parsed.active);
    setMode(parsed.mode);

    if (parsed.active) {
      setSharedToken(parsed.sharedToken);
      setPerJenis(parsed.perJenis);
      try {
        localStorage.setItem(
          DRAFT_STORAGE_KEY,
          JSON.stringify({ sharedToken: parsed.sharedToken, perJenis: parsed.perJenis })
        );
      } catch {
        // Ignore storage restrictions
      }
    } else {
      try {
        const rawDraft = localStorage.getItem(DRAFT_STORAGE_KEY);
        if (rawDraft) {
          const draft = JSON.parse(rawDraft) as {
            sharedToken?: string;
            perJenis?: Partial<Record<JenisTes, string>>;
          };
          if (draft.sharedToken) setSharedToken(draft.sharedToken);
          if (draft.perJenis) {
            setPerJenis((prev) => ({ ...prev, ...draft.perJenis }));
          }
        }
      } catch {
        // Ignore parse errors
      }
    }
  }, [pengaturan]);

  const currentInputValue = mode === 'bersama' ? sharedToken : perJenis[selectedJenis];

  const updateCurrentToken = (val: string) => {
    const cleaned = val.toUpperCase().replace(/\s+/g, '');
    if (mode === 'bersama') {
      setSharedToken(cleaned);
    } else {
      setPerJenis((prev) => ({ ...prev, [selectedJenis]: cleaned }));
    }
    if (cleaned && !active) {
      setActive(true);
    }
  };

  const handleGenerateToken = () => {
    const code = generateRandomToken(6);
    updateCurrentToken(code);
    setActive(true);
  };

  const handleCopyToken = async () => {
    const textToCopy = currentInputValue.trim();
    if (!textToCopy) {
      onNotify('warning', 'Belum ada kode token', 'Isi atau acak kode token terlebih dahulu.');
      return;
    }
    try {
      await navigator.clipboard.writeText(textToCopy);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
      onNotify('success', 'Token disalin', `Kode token ${textToCopy} siap dibagikan ke siswa.`);
    } catch {
      onNotify('info', 'Salin manual', `Kode token aktif: ${textToCopy}`);
    }
  };

  const handleSaveToken = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();

    if (active) {
      if (mode === 'bersama' && !sharedToken.trim()) {
        onNotify('warning', 'Token masih kosong', 'Ketik atau klik Acak Token terlebih dahulu.');
        return;
      }
      if (mode === 'per_jenis' && !JENIS_LIST.some((j) => perJenis[j.id].trim() !== '')) {
        onNotify('warning', 'Belum ada token terisi', 'Isi minimal satu jenis tes (UH, STS, SAS, atau SAT).');
        return;
      }
    }

    const serialized = serializeTokenConfig({
      active,
      mode,
      sharedToken,
      perJenis,
    });

    try {
      localStorage.setItem(DRAFT_STORAGE_KEY, JSON.stringify({ sharedToken, perJenis }));
    } catch {
      // Ignore storage error
    }

    const effectiveStrict = keamananKetat ?? Boolean(pengaturan.KEAMANAN_KETAT ?? true);
    const effectiveKunci = tampilkanKunci ?? Boolean(pengaturan.TAMPILKAN_KUNCI ?? false);
    const effectiveKktp = Number(kktp ?? pengaturan.KKTP ?? 75);

    setSaving(true);
    try {
      const pengPayload = {
        KKTP: effectiveKktp,
        ...(pengaturan.KKTP_PER_MAPEL_JSON
          ? { KKTP_PER_MAPEL_JSON: pengaturan.KKTP_PER_MAPEL_JSON }
          : {}),
        TOKEN_GLOBAL: serialized,
        TOKEN_UH: active ? (mode === 'bersama' ? sharedToken : perJenis.UH).trim().toUpperCase() : '',
        TOKEN_STS: active ? (mode === 'bersama' ? sharedToken : perJenis.STS).trim().toUpperCase() : '',
        TOKEN_SAS: active ? (mode === 'bersama' ? sharedToken : perJenis.SAS).trim().toUpperCase() : '',
        TOKEN_SAT: active ? (mode === 'bersama' ? sharedToken : perJenis.SAT).trim().toUpperCase() : '',
        TOKEN_AKTIF: active,
        NAMA_KEPSEK: String(pengaturan.NAMA_KEPSEK || ''),
        NIP_KEPSEK: String(pengaturan.NIP_KEPSEK || ''),
        NAMA_GURU: String(pengaturan.NAMA_GURU || ''),
        NIP_GURU: String(pengaturan.NIP_GURU || ''),
        KEAMANAN_KETAT: effectiveStrict,
        STRICT_MODE: effectiveStrict,
        TAMPILKAN_KUNCI: effectiveKunci,
        KUNCI_JAWABAN_AKTIF: effectiveKunci,
      };
      await gasPost('savePengaturan', {
        pengaturan: pengPayload,
        ...pengPayload,
      });

      await onRefreshData();
      onNotify(
        'success',
        active ? 'Token evaluasi diaktifkan' : 'Token evaluasi dinonaktifkan',
        active
          ? 'Siswa wajib memasukkan token yang sesuai saat memulai ujian.'
          : 'Siswa dapat mengerjakan evaluasi tanpa token.'
      );
    } catch (err) {
      onNotify('error', 'Gagal menyimpan token', err instanceof Error ? err.message : undefined);
    } finally {
      setSaving(false);
    }
  };

  // Live saved status from backend
  const savedConfig = parseTokenConfig(pengaturan);

  return (
    <form
      onSubmit={handleSaveToken}
      className="no-print surface-card h-full rounded-2xl p-5 sm:p-6 border-[#CBD5E1] shadow-[0_12px_30px_-8px_rgba(37,99,235,0.12)] flex flex-col justify-between gap-3.5"
    >
      <div className="space-y-3">
        {/* Header */}
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-[#2563EB] text-white shadow-sm flex items-center justify-center shrink-0">
            <KeyRound className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-base font-bold text-slate-900 leading-tight">
              Token Sesi Evaluasi (UH, STS, SAS, SAT)
            </h2>
            <p className="text-xs text-slate-600 mt-0.5">
              Atur kode masuk ujian siswa secara langsung.
            </p>
          </div>
        </div>

        {/* Blok 1: Status & Aktivasi Token */}
        <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex flex-wrap items-center gap-2 min-w-0">
            {savedConfig.active ? (
              <div className="inline-flex flex-wrap items-center gap-2 px-3 py-1.5 rounded-lg bg-[#ECFDF5] border border-[#A7F3D0]">
                <span className="inline-flex items-center gap-1 text-xs font-bold text-[#047857]">
                  <Lock className="w-3.5 h-3.5" />
                  Aktif:
                </span>
                {savedConfig.mode === 'bersama' ? (
                  <span className="text-sm font-mono font-bold tracking-wider text-[#047857] tabular-nums">
                    {savedConfig.sharedToken}
                  </span>
                ) : (
                  <div className="flex flex-wrap items-center gap-1 text-[11px] font-mono font-bold text-[#047857]">
                    {JENIS_LIST.filter((j) => savedConfig.perJenis[j.id]).map((j) => (
                      <span
                        key={j.id}
                        className="px-1.5 py-0.5 rounded bg-white border border-[#A7F3D0]"
                      >
                        {j.label}: {savedConfig.perJenis[j.id]}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            ) : (
              <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white border border-[#CBD5E1] text-xs font-bold text-[#334155]">
                <Unlock className="w-3.5 h-3.5" />
                <span>Token Nonaktif (Bebas)</span>
              </div>
            )}
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => setActive(true)}
              className={`tab-capsule px-3 py-1.5 text-xs font-bold ${
                active
                  ? 'bg-[#ECFDF5] text-[#047857] border-[#A7F3D0] shadow-xs'
                  : 'bg-[#FFFFFF] text-[#334155] border-[#CBD5E1] hover:bg-[#F8FAFC]'
              }`}
            >
              Aktif
            </button>
            <button
              type="button"
              onClick={() => setActive(false)}
              className={`tab-capsule px-3 py-1.5 text-xs font-bold ${
                !active
                  ? 'bg-[#2563EB] text-white border-transparent shadow-xs'
                  : 'bg-[#FFFFFF] text-[#334155] border-[#CBD5E1] hover:bg-[#F8FAFC]'
              }`}
            >
              Nonaktif
            </button>
          </div>
        </div>

        {/* Blok 2: Mode Token */}
        <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-bold text-slate-700">Mode Pemberlakuan Token</span>
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => setMode('bersama')}
                className={`tab-capsule px-3 py-1.5 text-xs font-bold ${
                  mode === 'bersama'
                    ? 'bg-[#2563EB] text-white border-transparent shadow-xs'
                    : 'bg-white text-[#334155] border-[#CBD5E1] hover:bg-slate-50'
                }`}
              >
                Token Bersama (Semua Tes)
              </button>
              <button
                type="button"
                onClick={() => setMode('per_jenis')}
                className={`tab-capsule px-3 py-1.5 text-xs font-bold ${
                  mode === 'per_jenis'
                    ? 'bg-[#2563EB] text-white border-transparent shadow-xs'
                    : 'bg-white text-[#334155] border-[#CBD5E1] hover:bg-slate-50'
                }`}
              >
                Per Jenis Tes (UH–SAT)
              </button>
            </div>
          </div>

          {mode === 'per_jenis' && (
            <div className="flex flex-wrap items-center gap-1.5 pt-1 border-t border-slate-200/80">
              {JENIS_LIST.map((j) => {
                const isSel = selectedJenis === j.id;
                const val = perJenis[j.id];
                return (
                  <button
                    key={j.id}
                    type="button"
                    onClick={() => setSelectedJenis(j.id)}
                    className={`tab-capsule px-3 py-1 text-xs font-bold ${
                      isSel
                        ? 'bg-[#2563EB] text-white border-transparent shadow-xs'
                        : 'bg-[#FFFFFF] text-[#334155] border-[#CBD5E1] hover:bg-[#F8FAFC]'
                    }`}
                  >
                    {j.label}
                    {val ? ` · ${val}` : ''}
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Blok 3: Input & Simpan Token */}
      <div className="pt-3 border-t border-slate-100 space-y-1.5">
        <label
          htmlFor="eval-token-input"
          className="block text-xs font-semibold text-slate-700"
        >
          {mode === 'bersama' ? 'Kode Token Semua Jenis Tes' : `Kode Token ${selectedJenis}`}
        </label>
        <div className="flex flex-wrap items-center gap-2">
          <input
            id="eval-token-input"
            type="text"
            value={currentInputValue}
            onChange={(e) => updateCurrentToken(e.target.value)}
            placeholder={
              mode === 'bersama'
                ? 'Kode token (misal: K5HEBAT)'
                : `Kode token ${selectedJenis}`
            }
            aria-label="Kode token evaluasi"
            className="w-full sm:flex-1 sm:min-w-[140px] px-3.5 py-2 text-sm font-mono font-bold tracking-wider uppercase bg-slate-50 border border-[#CBD5E1] rounded-xl text-[#0F172A] focus:outline-none focus:border-[#2563EB] focus:bg-white"
          />

          <button
            type="button"
            onClick={handleGenerateToken}
            className="btn-depth inline-flex items-center gap-1.5 px-3 py-2 text-xs font-bold text-[#0F172A] bg-[#FFFFFF] border border-[#CBD5E1] hover:bg-[#F8FAFC] rounded-xl"
          >
            <RefreshCw className="w-3.5 h-3.5 text-[#2563EB]" />
            <span>Acak</span>
          </button>

          <button
            type="button"
            onClick={handleCopyToken}
            className="btn-depth inline-flex items-center gap-1.5 px-3 py-2 text-xs font-bold text-[#0F172A] bg-[#FFFFFF] border border-[#CBD5E1] hover:bg-[#F8FAFC] rounded-xl"
          >
            {copied ? (
              <Check className="w-3.5 h-3.5 text-[#047857]" />
            ) : (
              <Copy className="w-3.5 h-3.5 text-[#475569]" />
            )}
            <span>{copied ? 'Tersalin' : 'Salin'}</span>
          </button>

          <button
            type="submit"
            disabled={saving}
            className="btn-depth inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold text-white bg-[#2563EB] hover:bg-[#1D4ED8] border border-transparent rounded-xl disabled:opacity-50"
          >
            <Save className="w-3.5 h-3.5" />
            <span>{saving ? 'Menyimpan...' : 'Simpan Token'}</span>
          </button>
        </div>
      </div>
    </form>
  );
};
