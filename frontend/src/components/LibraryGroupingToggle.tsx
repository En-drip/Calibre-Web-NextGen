import { useT } from '../lib/i18n';
import styles from './LibraryGroupingToggle.module.css';

interface LibraryGroupingToggleProps {
  grouped: boolean;
  onChange: (grouped: boolean) => void;
}

export function LibraryGroupingToggle({ grouped, onChange }: LibraryGroupingToggleProps) {
  const t = useT();
  return (
    <div className={styles.toggle} role="group" aria-label={t('Library view')} data-testid="library-grouping-toggle">
      <button type="button" aria-pressed={grouped} onClick={() => onChange(true)}>{t('By series')}</button>
      <button type="button" aria-pressed={!grouped} onClick={() => onChange(false)}>{t('Flat list')}</button>
    </div>
  );
}
