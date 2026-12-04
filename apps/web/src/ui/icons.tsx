// Icons from the Figma "00 — Components" page (icon/*). Paths are copied from the Figma SVG export;
// each icon takes its colour from the surrounding text token through currentColor.
import type { SVGProps } from 'react';

export type IconProps = Omit<SVGProps<SVGSVGElement>, 'children'> & { size?: number };

function createIcon(name: string, paths: string[], viewBox = '0 0 24 24') {
  function Icon({ size = 24, className, ...rest }: IconProps) {
    return (
      <svg
        width={size}
        height={size}
        viewBox={viewBox}
        fill="none"
        stroke="currentColor"
        strokeWidth={1.6}
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
        focusable="false"
        className={`shrink-0 ${className ?? ''}`}
        {...rest}
      >
        {paths.map((d) => (
          <path key={d} d={d} />
        ))}
      </svg>
    );
  }
  Icon.displayName = name;
  return Icon;
}

export const IconHome = createIcon('IconHome', [
  'M3 10.5L12 3L21 10.5V20C21 20.2652 20.8946 20.5196 20.7071 20.7071C20.5196 20.8946 20.2652 21 20 21H15V15H9V21H4C3.73478 21 3.48043 20.8946 3.29289 20.7071C3.10536 20.5196 3 20.2652 3 20V10.5Z',
]);

/** Theme switch (brand guide). */
export const IconSun = createIcon('IconSun', [
  'M12 8a4 4 0 1 0 0 8a4 4 0 1 0 0-8Z',
  'M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M18.7 5.3l-1.4 1.4M6.7 17.3l-1.4 1.4',
]);
export const IconMoon = createIcon('IconMoon', ['M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5Z']);

export const IconTasks = createIcon('IconTasks', [
  'M7 3H17C19.2091 3 21 4.79086 21 7V17C21 19.2091 19.2091 21 17 21H7C4.79086 21 3 19.2091 3 17V7C3 4.79086 4.79086 3 7 3Z',
  'M8 12L11 15L16 9',
]);

export const IconContracts = createIcon('IconContracts', [
  'M14 3H7C6.46957 3 5.96086 3.21071 5.58579 3.58579C5.21071 3.96086 5 4.46957 5 5V19C5 19.5304 5.21071 20.0391 5.58579 20.4142C5.96086 20.7893 6.46957 21 7 21H17C17.5304 21 18.0391 20.7893 18.4142 20.4142C18.7893 20.0391 19 19.5304 19 19V8L14 3Z',
  'M14 3V8H19M9 13H15M9 17H15',
]);

export const IconInvoices = createIcon('IconInvoices', [
  'M5 3H19V21L16 19L14 21L12 19L10 21L8 19L5 21V3Z',
  'M9 8H15M9 12H15',
]);

const DAUOB_MARK =
  'M12 3L17.25 8.25L14.25 11.25L9 6ZM21 12L15.75 17.25L12.75 14.25L18 9ZM12 21L6.75 15.75L9.75 12.75L15 18ZM3 12L8.25 6.75L11.25 9.75L6 15Z';

/** The same mark with wider gaps, so the bands stay apart at 16px and under. */
const DAUOB_MARK_SMALL =
  'M12 3L16.875 7.875L13.875 10.875L9 6ZM21 12L16.125 16.875L13.125 13.875L18 9ZM12 21L7.125 16.125L10.125 13.125L15 18ZM3 12L7.875 7.125L10.875 10.125L6 15Z';

/**
 * Dauob's mark: four bands woven into a diamond. The one filled icon; every other icon is a 1.6 stroke.
 * No stroke here, it would close the gaps between the bands.
 */
export function IconDauob({ size = 24, className, ...rest }: IconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="currentColor"
      stroke="none"
      aria-hidden="true"
      focusable="false"
      className={`shrink-0 ${className ?? ''}`}
      {...rest}
    >
      <path d={size <= 16 ? DAUOB_MARK_SMALL : DAUOB_MARK} />
    </svg>
  );
}

export const IconSettings = createIcon('IconSettings', [
  'M4 7H14M18 7H20M4 17H8M12 17H20',
  'M18 7C18 8.10457 17.1046 9 16 9C14.8954 9 14 8.10457 14 7C14 5.89543 14.8954 5 16 5C17.1046 5 18 5.89543 18 7Z',
  'M12 17C12 18.1046 11.1046 19 10 19C8.89543 19 8 18.1046 8 17C8 15.8954 8.89543 15 10 15C11.1046 15 12 15.8954 12 17Z',
]);

export const IconSearch = createIcon('IconSearch', [
  'M18 11C18 14.866 14.866 18 11 18C7.13401 18 4 14.866 4 11C4 7.13401 7.13401 4 11 4C14.866 4 18 7.13401 18 11Z',
  'M20 20L16.5 16.5',
]);

export const IconBell = createIcon('IconBell', [
  'M6 8C6 6.4087 6.63214 4.88258 7.75736 3.75736C8.88258 2.63214 10.4087 2 12 2C13.5913 2 15.1174 2.63214 16.2426 3.75736C17.3679 4.88258 18 6.4087 18 8C18 15 21 17 21 17H3C3 17 6 15 6 8Z',
  'M10 21C10 21.5304 10.2107 22.0391 10.5858 22.4142C10.9609 22.7893 11.4696 23 12 23C12.5304 23 13.0391 22.7893 13.4142 22.4142C13.7893 22.0391 14 21.5304 14 21',
]);

const IconArrowBase = createIcon('IconArrowBase', ['M17 7L7 17M15 17H7V9']);

/** Points toward the end of the reading direction: ↙ in Arabic, mirrored to ↘ in English. */
export function IconArrow({ className, ...rest }: IconProps) {
  return <IconArrowBase className={`ltr:-scale-x-100 ${className ?? ''}`} {...rest} />;
}

const IconSendBase = createIcon('IconSendBase', ['M15.8333 10H4.16667M9.16667 15L4.16667 10L9.16667 5'], '0 0 20 20');

/** Dauob composer send arrow (Figma 06 «Send»): points to the reading end, ← in Arabic, → in English. */
export function IconSend({ className, ...rest }: IconProps) {
  return <IconSendBase className={`ltr:-scale-x-100 ${className ?? ''}`} {...rest} />;
}

const IconBackBase = createIcon('IconBackBase', ['M4.58333 11H17.4167M11.9167 16.5L17.4167 11L11.9167 5.5'], '0 0 22 22');

/** Back arrow (Figma M11 «Back»): points to the reading start, → in Arabic, ← in English. */
export function IconBack({ className, ...rest }: IconProps) {
  return <IconBackBase className={`ltr:-scale-x-100 ${className ?? ''}`} {...rest} />;
}

/** Check mark used inside the Checkbox (Figma node 6:247, 14×14). */
export const IconCheck = createIcon('IconCheck', ['M2.91666 6.99998L5.83333 9.91665L11.0833 4.08331'], '0 0 14 14');

/** «More» (⋯) from the M16 notifications header (Figma node 100:1942, 22×22). */
export const IconMore = createIcon(
  'IconMore',
  [
    'M5.86667 11C5.86667 11.7088 5.2921 12.2833 4.58333 12.2833C3.87457 12.2833 3.3 11.7088 3.3 11C3.3 10.2912 3.87457 9.71667 4.58333 9.71667C5.2921 9.71667 5.86667 10.2912 5.86667 11Z',
    'M12.2833 11C12.2833 11.7088 11.7088 12.2833 11 12.2833C10.2912 12.2833 9.71667 11.7088 9.71667 11C9.71667 10.2912 10.2912 9.71667 11 9.71667C11.7088 9.71667 12.2833 10.2912 12.2833 11Z',
    'M18.7 11C18.7 11.7088 18.1254 12.2833 17.4167 12.2833C16.7079 12.2833 16.1333 11.7088 16.1333 11C16.1333 10.2912 16.7079 9.71667 17.4167 9.71667C18.1254 9.71667 18.7 10.2912 18.7 11Z',
  ],
  '0 0 22 22',
);

/** Where a client message came from. Figma has no channel icons; drawn to the guide (24 grid, 1.6 stroke). */
export const IconMail = createIcon('IconMail', [
  'M5 5H19C20.1046 5 21 5.89543 21 7V17C21 18.1046 20.1046 19 19 19H5C3.89543 19 3 18.1046 3 17V7C3 5.89543 3.89543 5 5 5Z',
  'M4 7.5L12 13L20 7.5',
]);
export const IconChat = createIcon('IconChat', [
  'M12 3.5C16.6944 3.5 20.5 7.30558 20.5 12C20.5 16.6944 16.6944 20.5 12 20.5C10.5 20.5 9.1 20.1 7.9 19.45L3.5 20.5L4.7 16.4C3.94 15.1 3.5 13.6 3.5 12C3.5 7.30558 7.30558 3.5 12 3.5Z',
  'M8.5 10.5H15.5M8.5 14H13',
]);

export const ICONS = {
  home: IconHome,
  tasks: IconTasks,
  contracts: IconContracts,
  invoices: IconInvoices,
  dauob: IconDauob,
  settings: IconSettings,
  search: IconSearch,
  bell: IconBell,
  arrow: IconArrow,
} as const;
