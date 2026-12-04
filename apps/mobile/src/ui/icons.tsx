// Figma «00 — Components» icons; paths generated from apps/web/src/ui/icons.tsx.
import Svg, { Path } from 'react-native-svg';

export type IconProps = { size?: number; color: string };

function createIcon(paths: string[]) {
  return function Icon({ size = 24, color }: IconProps) {
    return (
      <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round">
        {paths.map((d) => (
          <Path key={d} d={d} />
        ))}
      </Svg>
    );
  };
}

export const IconHome = createIcon([
  'M3 10.5L12 3L21 10.5V20C21 20.2652 20.8946 20.5196 20.7071 20.7071C20.5196 20.8946 20.2652 21 20 21H15V15H9V21H4C3.73478 21 3.48043 20.8946 3.29289 20.7071C3.10536 20.5196 3 20.2652 3 20V10.5Z',
]);

export const IconTasks = createIcon([
  'M7 3H17C19.2091 3 21 4.79086 21 7V17C21 19.2091 19.2091 21 17 21H7C4.79086 21 3 19.2091 3 17V7C3 4.79086 4.79086 3 7 3Z',
  'M8 12L11 15L16 9',
]);

export const IconContracts = createIcon([
  'M14 3H7C6.46957 3 5.96086 3.21071 5.58579 3.58579C5.21071 3.96086 5 4.46957 5 5V19C5 19.5304 5.21071 20.0391 5.58579 20.4142C5.96086 20.7893 6.46957 21 7 21H17C17.5304 21 18.0391 20.7893 18.4142 20.4142C18.7893 20.0391 19 19.5304 19 19V8L14 3Z',
  'M14 3V8H19M9 13H15M9 17H15',
]);

export const IconInvoices = createIcon([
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
export function IconDauob({ size = 24, color }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Path d={size <= 16 ? DAUOB_MARK_SMALL : DAUOB_MARK} fill={color} />
    </Svg>
  );
}

export const IconSearch = createIcon([
  'M18 11C18 14.866 14.866 18 11 18C7.13401 18 4 14.866 4 11C4 7.13401 7.13401 4 11 4C14.866 4 18 7.13401 18 11Z',
  'M20 20L16.5 16.5',
]);

export const IconBell = createIcon([
  'M6 8C6 6.4087 6.63214 4.88258 7.75736 3.75736C8.88258 2.63214 10.4087 2 12 2C13.5913 2 15.1174 2.63214 16.2426 3.75736C17.3679 4.88258 18 6.4087 18 8C18 15 21 17 21 17H3C3 17 6 15 6 8Z',
  'M10 21C10 21.5304 10.2107 22.0391 10.5858 22.4142C10.9609 22.7893 11.4696 23 12 23C12.5304 23 13.0391 22.7893 13.4142 22.4142C13.7893 22.0391 14 21.5304 14 21',
]);
