import React from 'react';

function Svg({ size = 18, children, ...props }) {
  return (
    <svg
      viewBox="0 0 24 24"
      width={size}
      height={size}
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
      {...props}
    >
      {children}
    </svg>
  );
}

export function LogoIcon({ size = 22, ...props }: any) {
  return (
    <Svg size={size} strokeWidth="2.35" {...props}>
      <path d="M8.72 6.94L5.44 12L8.72 17.06" />
      <path d="M15.28 6.94L18.56 12L15.28 17.06" />
      <rect x="10.73" y="9.52" width="2.53" height="4.97" rx="0.94" fill="currentColor" stroke="none" />
    </Svg>
  );
}

export function ChatIcon({ size = 20, ...props }) {
  return (
    <Svg size={size} {...props}>
      <path d="M20 15a2 2 0 0 1-2 2H8l-4 3V6a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2z" />
      <path d="M8 9h8" />
      <path d="M8 12.5h5" />
    </Svg>
  );
}

export function GitIcon({ size = 20, ...props }) {
  return (
    <Svg size={size} {...props}>
      <circle cx="6" cy="5" r="2" />
      <circle cx="6" cy="19" r="2" />
      <circle cx="18" cy="9" r="2" />
      <path d="M6 7v10" />
      <path d="M18 11c0 4-6 2.5-12 3" />
    </Svg>
  );
}

export function TerminalIcon({ size = 20, ...props }) {
  return (
    <Svg size={size} {...props}>
      <rect x="3" y="4" width="18" height="16" rx="3" />
      <path d="M7 9l3 3-3 3" />
      <path d="M12.5 15H17" />
    </Svg>
  );
}

export function PlusIcon({ size = 16, ...props }) {
  return (
    <Svg size={size} {...props}>
      <path d="M12 5v14" />
      <path d="M5 12h14" />
    </Svg>
  );
}

export function PinIcon({ size = 14, ...props }: any) {
  return (
    <Svg size={size} {...props}>
      <path d="M9 4h6l-1.2 5.2 3.2 2.8H7l3.2-2.8z" />
      <path d="M12 12v8" />
    </Svg>
  );
}

export function EditIcon({ size = 14, ...props }: any) {
  return (
    <Svg size={size} {...props}>
      <path d="M4 20h4l11-11-4-4L4 16z" />
      <path d="M13.5 6.5l4 4" />
    </Svg>
  );
}

export function TrashIcon({ size = 15, ...props }) {
  return (
    <Svg size={size} {...props}>
      <path d="M4 7h16" />
      <path d="M9 7V4.5h6V7" />
      <path d="M6.5 7l.8 12a1.5 1.5 0 0 0 1.5 1.4h6.4a1.5 1.5 0 0 0 1.5-1.4l.8-12" />
      <path d="M10 11v5.5" />
      <path d="M14 11v5.5" />
    </Svg>
  );
}

export function SettingsIcon({ size = 16, ...props }) {
  return (
    <Svg size={size} {...props}>
      <circle cx="12" cy="12" r="3" />
      <path d="M19.4 15a1.7 1.7 0 0 0 .34 1.87l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.7 1.7 0 0 0-1.87-.34 1.7 1.7 0 0 0-1.03 1.56V21a2 2 0 1 1-4 0v-.09a1.7 1.7 0 0 0-1.1-1.56 1.7 1.7 0 0 0-1.87.34l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.7 1.7 0 0 0 .34-1.87 1.7 1.7 0 0 0-1.56-1.03H3a2 2 0 1 1 0-4h.09a1.7 1.7 0 0 0 1.56-1.1 1.7 1.7 0 0 0-.34-1.87l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.7 1.7 0 0 0 1.87.34h.01A1.7 1.7 0 0 0 10 3.09V3a2 2 0 1 1 4 0v.09a1.7 1.7 0 0 0 1.03 1.56 1.7 1.7 0 0 0 1.87-.34l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.7 1.7 0 0 0-.34 1.87v.01A1.7 1.7 0 0 0 20.91 10H21a2 2 0 1 1 0 4h-.09a1.7 1.7 0 0 0-1.51 1z" />
    </Svg>
  );
}

export function FolderIcon({ size = 16, ...props }) {
  return (
    <Svg size={size} {...props}>
      <path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />
    </Svg>
  );
}

export function RefreshIcon({ size = 16, ...props }) {
  return (
    <Svg size={size} {...props}>
      <path d="M20 11a8 8 0 1 0-.9 4.6" />
      <path d="M20 4v7h-7" />
    </Svg>
  );
}

export function BranchIcon({ size = 15, ...props }) {
  return (
    <Svg size={size} {...props}>
      <circle cx="6" cy="5" r="2" />
      <circle cx="6" cy="19" r="2" />
      <circle cx="18" cy="8" r="2" />
      <path d="M6 7v10" />
      <path d="M18 10c0 4-5 2.5-9.5 3.5" />
    </Svg>
  );
}

export function CloseIcon({ size = 18, ...props }) {
  return (
    <Svg size={size} {...props}>
      <path d="M6 6l12 12" />
      <path d="M18 6L6 18" />
    </Svg>
  );
}

export function KeyIcon({ size = 15, ...props }) {
  return (
    <Svg size={size} {...props}>
      <circle cx="8" cy="15" r="4" />
      <path d="M11 12l8-8" />
      <path d="M16 7l3 3" />
      <path d="M13 10l2 2" />
    </Svg>
  );
}

export function FileIcon({ size = 15, ...props }) {
  return (
    <Svg size={size} {...props}>
      <path d="M6 3h8l4 4v14H6z" />
      <path d="M14 3v4h4" />
    </Svg>
  );
}

export function ChevronRightIcon({ size = 14, ...props }) {
  return (
    <Svg size={size} {...props}>
      <path d="M9 6l6 6-6 6" />
    </Svg>
  );
}

export function ChevronDownIcon({ size = 14, ...props }) {
  return (
    <Svg size={size} {...props}>
      <path d="M6 9l6 6 6-6" />
    </Svg>
  );
}

export function SlidersIcon({ size = 15, ...props }) {
  return (
    <Svg size={size} {...props}>
      <path d="M4 7h9" />
      <path d="M17 7h3" />
      <circle cx="15" cy="7" r="2" />
      <path d="M4 17h3" />
      <path d="M11 17h9" />
      <circle cx="9" cy="17" r="2" />
    </Svg>
  );
}

export function SparkIcon({ size = 15, ...props }) {
  return (
    <Svg size={size} {...props}>
      <path d="M12 3l1.7 5.3L19 10l-5.3 1.7L12 17l-1.7-5.3L5 10l5.3-1.7z" />
      <path d="M18.5 15.5l.7 2.3 2.3.7-2.3.7-.7 2.3-.7-2.3-2.3-.7 2.3-.7z" />
    </Svg>
  );
}

export function MicIcon({ size = 16, ...props }: any) {
  return (
    <Svg size={size} {...props}>
      <rect x="9" y="3" width="6" height="11" rx="3" />
      <path d="M5.5 11.5a6.5 6.5 0 0 0 13 0" />
      <path d="M12 18v3" />
      <path d="M8.5 21h7" />
    </Svg>
  );
}

export function ArrowUpIcon({ size = 16, ...props }) {
  return (
    <Svg size={size} {...props}>
      <path d="M12 19V5" />
      <path d="M6 11l6-6 6 6" />
    </Svg>
  );
}
