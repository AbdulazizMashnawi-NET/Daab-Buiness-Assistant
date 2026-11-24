import { useLanguage } from '../context/LanguageContext';

interface BrandLogoProps {
  size?: 'sm' | 'md' | 'lg' | 'xl';
}

const SIZE_CLASSES: Record<NonNullable<BrandLogoProps['size']>, string> = {
  sm: 'h-11 w-auto',
  md: 'h-16 w-auto',
  lg: 'h-24 w-auto',
  xl: 'h-24 min-[600px]:h-[184px] w-auto',
};

export function BrandLogo({ size = 'md' }: BrandLogoProps) {
  const { t } = useLanguage();
  const sizeClass = SIZE_CLASSES[size];

  return (
    <span className="inline-flex items-center shrink-0 select-none">
      <img
        src="/assets/aistudio/daab-logo-light_a6229009.svg"
        alt={t.brandName}
        className={`${sizeClass} block dark:hidden shrink-0 object-contain`}
      />
      <img
        src="/assets/aistudio/daab-logo-dark_6a46e5f3.svg"
        alt={t.brandName}
        className={`${sizeClass} hidden dark:block shrink-0 object-contain`}
      />
    </span>
  );
}
