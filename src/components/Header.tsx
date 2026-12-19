import {
  Calendar,
  CalendarPlus,
  ClipboardList,
  Download,
  PanelLeftClose,
  PanelLeftOpen,
  Share2,
  Sparkles,
  Upload,
} from 'lucide-react';
import { useRef } from 'react';
import type { DatasetMeta } from '../types/tkb';

interface HeaderProps {
  meta: DatasetMeta | null;
  sidebarOpen: boolean;
  onToggleSidebar: () => void;
  onUploadExcel: (file: File) => void;
  onLoadPreset: () => void;
  onOpenQLDT: () => void;
  onExportICS: () => void;
  onShare: () => void;
  onExportPNG: () => void;
  exportingPNG?: boolean;
}

export function Header({
  meta,
  sidebarOpen,
  onToggleSidebar,
  onUploadExcel,
  onLoadPreset,
  onOpenQLDT,
  onExportICS,
  onShare,
  onExportPNG,
  exportingPNG,
}: HeaderProps) {
  const fileRef = useRef<HTMLInputElement>(null);

  return (
    <header className="no-print sticky top-0 z-30 flex h-14 shrink-0 items-center justify-between gap-2 border-b border-slate-800/80 bg-[#0d1118]/95 px-3 backdrop-blur md:px-4">
      <div className="flex min-w-0 items-center gap-2.5">
        <button
          onClick={onToggleSidebar}
          title={sidebarOpen ? 'Thu gọn bảng điều khiển' : 'Mở bảng điều khiển'}
          className="flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-lg border border-slate-800 bg-slate-900 text-slate-300 transition hover:border-slate-700 hover:bg-slate-800 hover:text-white"
        >
          {sidebarOpen ? <PanelLeftClose className="h-4 w-4" /> : <PanelLeftOpen className="h-4 w-4" />}
        </button>

        <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br from-blue-500 to-indigo-600 text-white shadow-sm shadow-blue-500/20">
          <Calendar className="h-4 w-4" />
        </div>

        <div className="min-w-0 leading-tight">
          <div className="flex items-center gap-2">
            <span className="truncate text-sm font-bold tracking-tight text-white">
              HUST Group TKB
            </span>
            <span className="hidden rounded bg-blue-500/15 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-blue-300 sm:inline">
              Nhóm
            </span>
          </div>
          <div className="truncate text-[11px] text-slate-400">
            {meta
              ? `Kỳ ${meta.semester}${meta.updatedAt ? ` · ${meta.updatedAt}` : ''} · ${meta.totalClasses.toLocaleString('vi-VN')} lớp`
              : 'Đang tải dữ liệu...'}
          </div>
        </div>

        <input
          ref={fileRef}
          type="file"
          accept=".xlsx,.xls"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) onUploadExcel(f);
            e.target.value = '';
          }}
        />
        <button
          onClick={() => fileRef.current?.click()}
          className="ml-1 hidden cursor-pointer items-center gap-1.5 rounded-lg border border-slate-700/80 bg-slate-900 px-2.5 py-1.5 text-xs font-medium text-slate-200 transition hover:border-slate-600 hover:bg-slate-800 lg:flex"
          title="Nạp file thời khóa biểu Excel (.xlsx) kỳ khác"
        >
          <Upload className="h-3.5 w-3.5 text-slate-400" />
          Đổi file TKB
        </button>
      </div>

      <div className="flex shrink-0 items-center gap-1.5">
        <button
          onClick={onLoadPreset}
          className="flex cursor-pointer items-center gap-1.5 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1.5 text-xs font-medium text-emerald-300 transition hover:bg-emerald-500/20"
          title="Khôi phục danh sách môn của Khôi, Lợi, Hiển, Sáng"
        >
          <Sparkles className="h-3.5 w-3.5" />
          <span className="hidden sm:inline">Mẫu 4 anh em</span>
        </button>

        <button
          onClick={onOpenQLDT}
          className="flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-700/80 bg-slate-900 px-2.5 py-1.5 text-xs font-medium text-slate-200 transition hover:border-slate-600 hover:bg-slate-800"
        >
          <ClipboardList className="h-3.5 w-3.5 text-blue-400" />
          <span className="hidden md:inline">Mã lớp QLĐT</span>
        </button>

        <button
          onClick={onExportICS}
          className="hidden cursor-pointer items-center gap-1.5 rounded-lg border border-slate-700/80 bg-slate-900 px-2.5 py-1.5 text-xs font-medium text-slate-200 transition hover:border-slate-600 hover:bg-slate-800 sm:flex"
          title="Tải lịch .ics cho Google Calendar / Apple Calendar"
        >
          <CalendarPlus className="h-3.5 w-3.5 text-emerald-400" />
          <span className="hidden lg:inline">Xuất .ics</span>
        </button>

        <button
          onClick={onShare}
          className="flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-700/80 bg-slate-900 px-2.5 py-1.5 text-xs font-medium text-slate-200 transition hover:border-slate-600 hover:bg-slate-800"
          title="Sao chép liên kết chia sẻ cả nhóm"
        >
          <Share2 className="h-3.5 w-3.5 text-violet-400" />
          <span className="hidden md:inline">Chia sẻ</span>
        </button>

        <button
          onClick={onExportPNG}
          disabled={exportingPNG}
          className="flex cursor-pointer items-center gap-1.5 rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white shadow-sm shadow-blue-600/30 transition hover:bg-blue-500 disabled:cursor-wait disabled:opacity-60"
        >
          <Download className="h-3.5 w-3.5" />
          <span className="hidden sm:inline">{exportingPNG ? 'Đang xuất...' : 'Tải ảnh PNG'}</span>
        </button>
      </div>
    </header>
  );
}
