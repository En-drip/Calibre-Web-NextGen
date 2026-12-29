import { useEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'wouter';
import { Download, Pin, PinOff, Unplug, X } from 'lucide-react';
import { PAGE_ICONS } from '../lib/pageIcons';
import { initials } from '../lib/initials';
import { useMe, useShelves } from '../lib/queries';
import { useT } from '../lib/i18n';
import { useDevices, isPresent } from '../lib/device';
import { useIsDrawerMode } from '../lib/a11y/useIsDrawerMode';
import { useFocusTrap } from '../lib/a11y/useFocusTrap';
import { useAnnouncer } from '../lib/a11y/announcer';
import { useMediaQuery } from '../lib/useMediaQuery';
import { usePersistentBool } from '../lib/usePersistentBool';
import { useShelfDrag } from './ShelfDrag';
import { canEditShelf } from '../lib/permissions';
import styles from './Sidebar.module.css';

const DESKTOP_RAIL_QUERY = '(min-width: 768px) and (hover: hover) and (pointer: fine)';
const SIDEBAR_PIN_KEY = 'cwng:sidebar-pinned';
const SHELFMARK_URL = 'https://searchbooks.gottipros.de';

function isActive(location: string, href: string): boolean {
  return href === '/' ? location === '/' : location === href || location.startsWith(`${href}/`);
}

interface SidebarProps {
  open: boolean;
  onClose: () => void;
  onNavigate: () => void;
}

export function Sidebar({ open, onClose, onNavigate }: SidebarProps) {
  const [location] = useLocation();
  const t = useT();
  const announce = useAnnouncer();
  const devices = useDevices();
  const me = useMe().data;
  const shelfDrag = useShelfDrag();
  const shelves = (useShelves().data?.items ?? []).filter((shelf) => canEditShelf(me, shelf));
  const dragging = !!shelfDrag?.drag;
  const navRef = useRef<HTMLElement>(null);
  const isDrawerMode = useIsDrawerMode();
  const isDesktopRail = useMediaQuery(DESKTOP_RAIL_QUERY);
  const [sidebarPinned, setSidebarPinned] = usePersistentBool(SIDEBAR_PIN_KEY, false);
  const [hoverSuppressed, setHoverSuppressed] = useState(false);
  const hoverExitObserved = useRef(false);
  const personalLibrary = me?.library_mode === 'personal_library';
  const showGlobalLibrary = personalLibrary && !!me?.role?.browse_global;
  const pinActive = isDesktopRail && sidebarPinned;
  const pinLabel = sidebarPinned ? t('Unpin sidebar') : t('Pin sidebar');

  useEffect(() => {
    const node = navRef.current;
    if (!node) return;
    if (isDrawerMode && !open) node.setAttribute('inert', '');
    else node.removeAttribute('inert');
  }, [isDrawerMode, open]);

  useEffect(() => {
    if (!hoverSuppressed) return;
    const trackPointerJourney = (event: PointerEvent) => {
      const node = navRef.current;
      if (!node) return;
      const pointerInsideNav = event.composedPath().includes(node);
      if (!hoverExitObserved.current) {
        if (!pointerInsideNav) hoverExitObserved.current = true;
        return;
      }
      if (pointerInsideNav) setHoverSuppressed(false);
    };
    window.addEventListener('pointermove', trackPointerJourney, true);
    return () => window.removeEventListener('pointermove', trackPointerJourney, true);
  }, [hoverSuppressed]);

  useFocusTrap(navRef, { onClose, active: isDrawerMode && open });

  const toggleSidebarPin = () => {
    const next = !sidebarPinned;
    setSidebarPinned(next);
    if (next) {
      setHoverSuppressed(false);
    } else {
      hoverExitObserved.current = true;
      setHoverSuppressed(true);
      document.getElementById('main')?.focus();
    }
    announce(next ? t('Sidebar pinned.') : t('Sidebar unpinned.'));
  };

  const linkClass = (href: string) => isActive(location, href) ? styles.itemActive : styles.item;

  return (
    <>
      {open && <div className={styles.scrim} onClick={onClose} aria-hidden="true" />}
      <div className={`${styles.rail}${pinActive ? ` ${styles.railPinned}` : ''}${dragging ? ` ${styles.bookDragging}` : ''}`}>
        <nav
          ref={navRef}
          className={`${open ? styles.navOpen : styles.nav}${hoverSuppressed ? ` ${styles.hoverSuppressed}` : ''}${pinActive ? ` ${styles.pinned}` : ''}${dragging ? ` ${styles.bookDragging}` : ''}`}
          data-shelf-drag-nav
          aria-label={t('Browse')}
          tabIndex={-1}
          onClickCapture={(event) => {
            if (event.target instanceof Element && event.target.closest('a[href]')) {
              hoverExitObserved.current = false;
              setHoverSuppressed(true);
            }
          }}
        >
          <button type="button" className={styles.drawerClose} onClick={onClose} aria-label={t('Close menu')}>
            <X size={20} aria-hidden="true" focusable={false} />
          </button>
          <ul className={styles.list} role="list">
            <li>
              <Link href="/" className={linkClass('/')} aria-current={isActive(location, '/') ? 'page' : undefined}
                onClick={onNavigate}>
                <PAGE_ICONS.library size={18} className={styles.icon} aria-hidden="true" focusable={false} />
                <span>{t(personalLibrary ? 'My Library' : 'Library')}</span>
              </Link>
            </li>
            {devices.filter(isPresent).map((device) => {
              const href = `/device/${encodeURIComponent(device.id)}`;
              const active = isActive(location, href);
              const eject = t('Eject {name}', { name: device.name });
              return (
                <li key={device.id}>
                  <ul className={styles.shelfList} role="list" aria-label={t('Connected device')}>
                    <li className={styles.sectionHeader} data-testid={`sidebar-device-${device.id}`}>
                      {device.status === 'connected' ? (
                        <>
                          <Link href={href} className={active ? styles.shelfItemActive : styles.shelfItem}
                            aria-current={active ? 'page' : undefined} onClick={onNavigate} title={device.name}>
                            <span className={styles.shelfInitials} aria-hidden="true">{initials(device.name)}</span>
                            <span className={styles.shelfName}>{device.name}</span>
                            <span className={styles.shelfCount}>{device.entries.length}</span>
                          </Link>
                          <button type="button" className={styles.sectionControl}
                            aria-label={eject} title={eject} data-testid={`sidebar-device-${device.id}-eject`}
                            disabled={device.busy !== null}
                            onClick={() => {
                              void device.eject().then(
                                () => announce(t('{name} ejected. It is safe to unplug.', { name: device.name })),
                                () => announce(t('Could not confirm safe eject. Keep the Kindle connected and try again.')),
                              );
                            }}>
                            <Unplug size={16} aria-hidden="true" focusable={false} />
                          </button>
                        </>
                      ) : (
                        <Link href={href} className={styles.shelfItem} onClick={onNavigate}
                          data-testid={`sidebar-device-${device.id}-state`}>
                          <span className={styles.shelfInitials} aria-hidden="true">{initials(device.name || device.label)}</span>
                          <span className={styles.shelfName}>
                            {device.status === 'connecting' ? t('Connecting…')
                              : device.status === 'ejected' ? t('{name} ejected', { name: device.name || device.label })
                              : t('{name} not connected', { name: device.label })}
                          </span>
                        </Link>
                      )}
                    </li>
                  </ul>
                </li>
              );
            })}
            {showGlobalLibrary && (
              <li>
                <Link href="/global" className={linkClass('/global')}
                  aria-current={isActive(location, '/global') ? 'page' : undefined} onClick={onNavigate}>
                  <PAGE_ICONS.globalLibrary size={18} className={styles.icon} aria-hidden="true" focusable={false} />
                  <span>{t('Global Library')}</span>
                </Link>
              </li>
            )}
            <li>
              <a href={SHELFMARK_URL} className={styles.item} target="_blank" rel="noopener noreferrer" onClick={onNavigate}>
                <Download size={18} className={styles.icon} aria-hidden="true" focusable={false} />
                <span>{t('Download Books')}</span>
              </a>
            </li>
            <li>
              <Link href="/tasks" className={linkClass('/tasks')}
                aria-current={isActive(location, '/tasks') ? 'page' : undefined} onClick={onNavigate}>
                <PAGE_ICONS.tasks size={18} className={styles.icon} aria-hidden="true" focusable={false} />
                <span>{t('Tasks')}</span>
              </Link>
            </li>
          </ul>
          {dragging && shelves.length > 0 && (
            <ul className={styles.shelfList} role="group" aria-label={t('Drop books on a shelf')}>
              {shelves.map((shelf) => {
                const canDrop = canEditShelf(me, shelf);
                return (
                  <li key={shelf.id}>
                    <div
                      className={`${styles.shelfItem}${canDrop ? ` ${styles.dropTarget}` : ''}${shelfDrag?.drag?.shelfId === shelf.id ? ` ${styles.dropOver}` : ''}`}
                      data-shelf-drop={canDrop ? shelf.id : undefined}
                      onDragOver={(event) => shelfDrag?.nativeOver(shelf.id, event)}
                      onDrop={(event) => shelfDrag?.nativeDrop(shelf.id, event)}
                      aria-label={shelf.name}
                    >
                      <span className={styles.shelfInitials} aria-hidden="true">{initials(shelf.name)}</span>
                      <span className={styles.shelfName}>{shelf.name}</span>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
          {isDesktopRail && (
            <div className={styles.pinRow}>
              <button type="button" className={styles.pinButton} onClick={toggleSidebarPin}
                aria-label={pinLabel} aria-pressed={sidebarPinned} title={pinLabel}>
                {sidebarPinned
                  ? <PinOff size={16} aria-hidden="true" focusable={false} />
                  : <Pin size={16} aria-hidden="true" focusable={false} />}
                <span>{pinLabel}</span>
              </button>
            </div>
          )}
        </nav>
      </div>
    </>
  );
}
