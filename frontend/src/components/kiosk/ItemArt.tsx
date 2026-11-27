import { artLabel, displayTag } from '../../lib/kiosk';
import { cn } from '../../lib/utils';
import type { MenuItemOut } from '../../types';

export function ItemArt({ item, big }: { item: MenuItemOut; big?: boolean }) {
  const tag = displayTag(item);
  return (
    <div className={cn('art', big && 'big')} aria-hidden="true">
      {item.image_url ? <img src={item.image_url} alt="" loading="lazy" /> : artLabel(item.name)}
      {tag && <span className="tag">{tag}</span>}
    </div>
  );
}

export function VegMark({ veg }: { veg: boolean }) {
  return <span className={cn('vm', veg ? 'v' : 'n')} title={veg ? 'Veg' : 'Non-veg'} />;
}
