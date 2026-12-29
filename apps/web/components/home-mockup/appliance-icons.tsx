import React from 'react';
import {
  Lightning,
  PhoneCall,
  SealCheck,
  ShieldCheck as PhosphorShieldCheck,
} from '@phosphor-icons/react';

type IconProps = {
  className?: string;
  size?: number | string;
};

/** Crisp filled phone handset icon from Phosphor Icons for CTA & hotline buttons. */
export function SolidPhoneIcon({ className, size = 16 }: IconProps) {
  return (
    <PhoneCall
      size={size}
      weight="fill"
      aria-hidden="true"
      className={className}
    />
  );
}

/** Duotone lightning bolt for Hero Commitment 1 ("Phản hồi nhanh"). */
export function HeroBoltIcon({ className, size = 16 }: IconProps) {
  return (
    <Lightning
      size={size}
      weight="duotone"
      color="#0084FF"
      aria-hidden="true"
      className={className}
    />
  );
}

/** Duotone shield with check for Hero Commitment 2 ("Thợ kinh nghiệm"). */
export function HeroShieldIcon({ className, size = 16 }: IconProps) {
  return (
    <PhosphorShieldCheck
      size={size}
      weight="duotone"
      color="#0084FF"
      aria-hidden="true"
      className={className}
    />
  );
}

/** Duotone verified seal for Hero Commitment 3 ("Bảo hành rõ ràng"). */
export function HeroAwardIcon({ className, size = 16 }: IconProps) {
  return (
    <SealCheck
      size={size}
      weight="duotone"
      color="#0084FF"
      aria-hidden="true"
      className={className}
    />
  );
}

/** Split air conditioner with cool airflow lines (Equipment Picker Tile 1). */
export function AcUnitIcon({ className }: IconProps) {
  return (
    <svg viewBox="0 0 48 48" fill="none" aria-hidden="true" className={className}>
      <rect
        x="5"
        y="11"
        width="38"
        height="17"
        rx="3.5"
        fill="#F2F7FF"
        fillOpacity="0.85"
        stroke="#0084FF"
        strokeWidth="2.1"
      />
      <rect x="6.2" y="12.2" width="35.6" height="14.6" rx="2.5" fill="#F2F7FF" />
      <path d="M8.5 23h31" stroke="#0084FF" strokeWidth="2" strokeLinecap="round" />
      <rect x="34" y="15.5" width="4.5" height="2" rx="1" fill="#0084FF" />
      <path
        d="M14 31.5 11.5 36M20.5 31.5v5M27.5 31.5v5M34 31.5l2.5 4.5"
        stroke="#0084FF"
        strokeWidth="2"
        strokeLinecap="round"
      />
    </svg>
  );
}

/** Front-loading washing machine icon (Equipment Picker Tile 2). */
export function WasherIcon({ className }: IconProps) {
  return (
    <svg viewBox="0 0 48 48" fill="none" aria-hidden="true" className={className}>
      <rect
        x="10"
        y="6"
        width="28"
        height="36"
        rx="3.5"
        fill="#F2F7FF"
        stroke="#0084FF"
        strokeWidth="2.1"
      />
      <path d="M10 13.5h28" stroke="#0084FF" strokeWidth="2" />
      <path d="M14 10h6" stroke="#0084FF" strokeWidth="2" strokeLinecap="round" />
      <circle cx="31" cy="10" r="1.5" fill="#0084FF" />
      <circle cx="34.5" cy="10" r="1.5" fill="#0084FF" />
      <circle cx="24" cy="27.5" r="9" fill="#ffffff" stroke="#0084FF" strokeWidth="2.1" />
      <circle cx="24" cy="27.5" r="6" fill="#F2F7FF" stroke="#0084FF" strokeWidth="1.6" />
      <path
        d="M19.5 27.5c1.5-2 3.2-2 4.5 0s3 2 4.5 0"
        stroke="#0084FF"
        strokeWidth="1.8"
        strokeLinecap="round"
      />
    </svg>
  );
}

/** Double-door upright refrigerator icon (Equipment Picker Tile 3). */
export function FridgeIcon({ className }: IconProps) {
  return (
    <svg viewBox="0 0 48 48" fill="none" aria-hidden="true" className={className}>
      <rect
        x="13"
        y="6"
        width="22"
        height="36"
        rx="3.5"
        fill="#F2F7FF"
        stroke="#0084FF"
        strokeWidth="2.1"
      />
      <path d="M13 19.5h22" stroke="#0084FF" strokeWidth="2.1" />
      <path
        d="M30.5 11v5M30.5 23.5v7"
        stroke="#0084FF"
        strokeWidth="2.2"
        strokeLinecap="round"
      />
      <rect x="17" y="24" width="4.5" height="6" rx="1" fill="#F2F7FF" stroke="#0084FF" strokeWidth="1.5" />
    </svg>
  );
}

/** Household plumbing faucet with left spout and falling drop (Equipment Picker Tile 4). */
export function PlumbingIcon({ className }: IconProps) {
  return (
    <svg viewBox="0 0 48 48" fill="none" aria-hidden="true" className={className}>
      <path
        d="M21 10h12M27 10v6.5"
        stroke="#0084FF"
        strokeWidth="2.2"
        strokeLinecap="round"
      />
      <path
        d="M39 17.5H20c-4.5 0-7.5 2.8-7.5 7v2.5h6v-1.2c0-1.3.9-2.1 2.3-2.1H39v-6.2Z"
        fill="#F2F7FF"
        stroke="#0084FF"
        strokeWidth="2.1"
        strokeLinejoin="round"
      />
      <path d="M39 14.5v12" stroke="#0084FF" strokeWidth="2.4" strokeLinecap="round" />
      <path
        d="M15.5 31.5c2.2 2.6 3.3 4.6 3.3 6.3a3.3 3.3 0 1 1-6.6 0c0-1.7 1.1-3.7 3.3-6.3Z"
        fill="#F2F7FF"
        stroke="#0084FF"
        strokeWidth="2"
      />
    </svg>
  );
}

/** Hot/cold water dispenser icon (Equipment Picker Tile 5). */
export function WaterDispenserIcon({ className }: IconProps) {
  return (
    <svg viewBox="0 0 48 48" fill="none" aria-hidden="true" className={className}>
      <rect
        x="14"
        y="6.5"
        width="20"
        height="35"
        rx="3.5"
        fill="#F2F7FF"
        stroke="#0084FF"
        strokeWidth="2.1"
      />
      <rect
        x="17.5"
        y="10.5"
        width="13"
        height="11"
        rx="2"
        fill="#ffffff"
        stroke="#0084FF"
        strokeWidth="1.8"
      />
      <circle cx="24" cy="16" r="2.3" fill="#FFF5EB" stroke="#0084FF" strokeWidth="1.6" />
      <circle cx="21" cy="26" r="1.4" fill="#0084FF" />
      <circle cx="27" cy="26" r="1.4" fill="#0084FF" />
      <path d="M14 31h20" stroke="#0084FF" strokeWidth="2" />
      <path d="M20 35.5h8" stroke="#0084FF" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}

/** Wall-mounted hot water heater tank icon (Equipment Picker Tile 6). */
export function WaterHeaterIcon({ className }: IconProps) {
  return (
    <svg viewBox="0 0 48 48" fill="none" aria-hidden="true" className={className}>
      <rect
        x="13.5"
        y="7.5"
        width="21"
        height="30"
        rx="4.5"
        fill="#F2F7FF"
        stroke="#0084FF"
        strokeWidth="2.1"
      />
      <circle cx="24" cy="18.5" r="4.8" fill="#ffffff" stroke="#0084FF" strokeWidth="2" />
      <circle cx="24" cy="18.5" r="1.6" fill="#0084FF" />
      <circle cx="21" cy="28.5" r="1.3" fill="#0084FF" />
      <circle cx="27" cy="28.5" r="1.3" fill="#0084FF" />
      <path d="M20 33h8" stroke="#0084FF" strokeWidth="1.8" strokeLinecap="round" />
      <path d="M20 37.5v3.5M28 37.5v3.5" stroke="#0084FF" strokeWidth="2.1" strokeLinecap="round" />
    </svg>
  );
}

/** Step 1 Headset with microphone icon (Quy trình phục vụ). */
export function StepHeadsetIcon({ className, size = 34 }: IconProps) {
  return (
    <svg viewBox="0 0 36 36" width={size} height={size} fill="none" aria-hidden="true" className={className}>
      <path
        d="M8 18a10 10 0 1 1 20 0"
        stroke="#0084FF"
        strokeWidth="2.4"
        strokeLinecap="round"
      />
      <rect
        x="5.5"
        y="16.5"
        width="4.8"
        height="8.5"
        rx="2.4"
        fill="#FFF5EB"
        stroke="#0084FF"
        strokeWidth="2"
      />
      <rect
        x="25.7"
        y="16.5"
        width="4.8"
        height="8.5"
        rx="2.4"
        fill="#FFF5EB"
        stroke="#0084FF"
        strokeWidth="2"
      />
      <path
        d="M28 24.5c0 3-2.5 5-6.5 5H19"
        stroke="#0084FF"
        strokeWidth="2.2"
        strokeLinecap="round"
      />
      <rect x="15" y="27.8" width="4.5" height="3.2" rx="1.6" fill="#0084FF" />
    </svg>
  );
}

/** Step 2 Magnifying glass icon (Quy trình phục vụ). */
export function StepSearchIcon({ className, size = 34 }: IconProps) {
  return (
    <svg viewBox="0 0 36 36" width={size} height={size} fill="none" aria-hidden="true" className={className}>
      <circle
        cx="16"
        cy="16"
        r="8.8"
        fill="#F2F7FF"
        stroke="#0084FF"
        strokeWidth="2.4"
      />
      <path
        d="M12.5 13a4.8 4.8 0 0 1 6.2-1"
        stroke="#ffffff"
        strokeWidth="2"
        strokeLinecap="round"
      />
      <path
        d="m22.5 22.5 6.5 6.5"
        stroke="#0084FF"
        strokeWidth="3.2"
        strokeLinecap="round"
      />
    </svg>
  );
}

/** Step 3 Crossed wrench and screwdriver icon (Quy trình phục vụ). */
export function CrossedToolsIcon({ className, size = 34 }: IconProps) {
  return (
    <svg
      viewBox="0 0 36 36"
      width={size}
      height={size}
      fill="none"
      aria-hidden="true"
      className={className}
    >
      <path
        d="M24.8 7.2a5 5 0 0 0-6.3 6.3l-9.6 9.6a2.6 2.6 0 1 0 3.7 3.7l9.6-9.6a5 5 0 0 0 6.3-6.3l-2.7 2.7-2.9-.7-.7-2.9 2.6-2.8Z"
        fill="#FFF5EB"
        stroke="#0084FF"
        strokeWidth="2.1"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="m10.5 8.2-3 3 3.4 3.4 1.8-1.8 11.4 11.4a2.3 2.3 0 0 0 3.2-3.2L15.9 9.6l1.8-1.8-3.4-3.4-3.8 3.8Z"
        fill="#F2F7FF"
        stroke="#0084FF"
        strokeWidth="2.1"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

/** Step 4 Shield with checkmark icon (Quy trình phục vụ). */
export function StepShieldIcon({ className, size = 34 }: IconProps) {
  return (
    <svg viewBox="0 0 36 36" width={size} height={size} fill="none" aria-hidden="true" className={className}>
      <path
        d="M18 5.5 7.5 9.8v8c0 7.2 4.5 13 10.5 15 6-2 10.5-7.8 10.5-15v-8L18 5.5Z"
        fill="#F2F7FF"
        stroke="#0084FF"
        strokeWidth="2.3"
        strokeLinejoin="round"
      />
      <path
        d="m13.2 18.2 3.2 3.2 6.6-6.6"
        stroke="#0084FF"
        strokeWidth="2.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

/** Pre-footer large speech bubble with 3 dots icon. */
export function PreFooterChatIcon({ className, size = 46 }: IconProps) {
  return (
    <svg viewBox="0 0 48 48" width={size} height={size} fill="none" aria-hidden="true" className={className}>
      <path
        d="M24 6C13.5 6 5 13.4 5 22.5c0 4.2 1.8 8 4.8 10.9L7.5 41l8.5-2.8c2.5.8 5.2 1.3 8 1.3 10.5 0 19-7.4 19-16.5S34.5 6 24 6Z"
        fill="#ffffff"
        stroke="#0084FF"
        strokeWidth="2.6"
        strokeLinejoin="round"
      />
      <circle cx="17.5" cy="22.8" r="2.2" fill="#0084FF" />
      <circle cx="24" cy="22.8" r="2.2" fill="#0084FF" />
      <circle cx="30.5" cy="22.8" r="2.2" fill="#0084FF" />
    </svg>
  );
}
