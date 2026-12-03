import { useLanguage } from '../context/LanguageContext';

export interface BrandMarkProps {
  /** Rendered width in px; height keeps the 84:72 ratio. */
  width?: number;
  className?: string;
  /** Decorative when a visible brand name sits next to it. */
  decorative?: boolean;
  /** One solid colour for printing, with a thin paper-coloured line keeping the word off the check. */
  solid?: boolean;
}

/**
 * The دأب mark (Figma "Logo"), drawn as a bare SVG, never boxed like the app icon. Two brand shades plus
 * a letterform that uses currentColor: `text-logo-cream` on black, `text-ink dark:text-logo-cream` on the
 * page surface.
 */
export function BrandMark(props: BrandMarkProps) {
  const { t } = useLanguage();
  return <BrandMarkSvg {...props} label={t.brandName} />;
}

/** The same mark without the language context, for the error page. */
export function BrandMarkSvg({ width = 84, className = '', decorative = false, solid = false, label }: BrandMarkProps & { label: string }) {
  return (
    <svg
      width={width}
      height={(width * 72) / 84}
      viewBox="0 0 84 72"
      role={decorative ? undefined : 'img'}
      aria-label={decorative ? undefined : label}
      aria-hidden={decorative || undefined}
      className={`shrink-0 ${className}`}
    >
      <path
        fill={solid ? 'currentColor' : 'var(--brand-deep)'}
        fillRule="evenodd"
        clipRule="evenodd"
        d="M55.3265 24.1781L55.0256 23.8772V23.6192L55.2405 23.4043L55.4125 23.6571L57.39 21.6848H57.4759L57.6049 21.8997L55.3265 24.1781ZM18.7861 60.7185L18.6571 60.6755L18.6348 60.3316L2.06432 43.738L2.10644 43.5961L11.478 34.2934L12.1658 34.9124L12.3378 34.6674L12.6387 35.0543V51.8199L27.0399 51.8628L27.3408 52.1638L18.7861 60.7185Z"
      />
      <path
        fill={solid ? 'currentColor' : 'var(--brand)'}
        fillRule="evenodd"
        clipRule="evenodd"
        d="M55.2405 43.0072L55.0256 42.7922V23.9632L55.2405 23.7482L55.3265 23.9202L57.347 21.8997L57.39 21.7544L71.3467 7.7994L72.4661 6.68169L72.608 6.64301L81.8936 15.9165L81.934 16.0532L67.1484 30.9273L67.4063 31.0993L67.1914 31.3142L67.0195 31.4002L56.9171 31.4432V40.6428L57.132 40.6858L57.347 40.9007L57.132 41.1157L56.9171 41.1587L55.3695 42.7063L55.2405 43.0072ZM28.0717 69.9156L18.6571 60.5036L18.7861 60.4606L27.0829 52.1638L26.911 52.0778L27.1259 51.8629H43.7196L43.7625 48.7247L43.9775 48.5097L44.2354 48.6817H44.5793L44.6653 48.5398L44.7513 48.6817H45.0952L45.3531 48.4238L45.5681 48.6387V51.8199L45.955 51.8629L46.1699 52.0778L45.955 52.2927H45.697L28.0717 69.9156ZM28.2866 64.2866L32.5855 59.9877V59.9018L33.0154 59.4719L32.5855 59.042V58.956L28.7595 55.13H28.6735L28.2436 54.7001L23.4719 59.4719L26.739 62.739V62.825L28.2436 64.3296L28.2866 64.2866Z"
      />
      <path
        fill="currentColor"
        style={solid ? { stroke: 'Canvas', strokeWidth: 4.8, paintOrder: 'stroke' } : undefined}
        fillRule="evenodd"
        clipRule="evenodd"
        d="M55.3265 13.3948L45.305 13.3879L45.3041 8.05732L45.3531 7.96619L46.2129 7.96017L46.2963 7.88537L46.3281 2.12488H55.3042V7.02559L50.8557 7.05741L50.7723 7.11157L50.768 7.71341L50.7714 7.88537L50.8557 7.96103L55.2405 7.96619L55.3265 8.04357V13.3948ZM46.0409 52.2068L45.955 52.1208L45.3101 52.0778V48.6387L45.2242 48.5527L45.3015 48.4667L45.305 15.4514L45.3531 15.3912L45.697 15.3878L55.2405 15.3964L55.2801 52.0778L54.8966 52.1414L46.1269 52.1449L46.0409 52.2068ZM43.9775 52.1208H12.4238L12.3808 35.0543L12.2948 34.9683L12.3636 31.0993H32.8116L32.8004 40.942L22.3971 40.9669L22.3223 41.0727V42.1044L22.3971 42.2102L22.5691 42.2136L34.0041 42.2102L34.066 42.1044L34.0901 31.0993H44.0248L44.0497 48.4667L44.1065 48.6387L44.0205 48.7247L43.9775 52.1208ZM76.477 52.138L56.6162 52.1242V42.2308L66.3316 42.2127L66.5036 42.2102L66.5543 42.1044L66.5036 40.9669L57.304 40.9678L57.218 41.0297L57.132 40.9437L56.6592 40.9007L56.7022 31.1423H67.0195L67.1054 31.0563L76.5217 31.0993L76.5466 51.6479L76.5423 52.0778L76.477 52.138ZM28.2436 64.5875L23.2139 59.4719L28.2436 54.4422L28.8025 54.9151L32.8434 58.956V59.042L33.2733 59.4719L32.8434 59.9017V59.9877L28.2436 64.5875Z"
      />
    </svg>
  );
}
