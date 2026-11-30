import { useEffect, useState } from 'react';
import { fetchCurrentFeaturedEvent } from '../api/eventsApi';
import { useDateLocales } from '../hooks/useDateLocales';
import EventBannerFrame, { eventBannerWhen } from './EventBannerFrame';

const FeaturedEventBanner = ({ hiddenEventId = null }) => {
  const { intl } = useDateLocales();
  const [featured, setFeatured] = useState(null);

  useEffect(() => {
    let cancelled = false;
    fetchCurrentFeaturedEvent()
      .then((data) => {
        if (!cancelled && data?.desktop_image && data?.mobile_image && data?.event_id) {
          setFeatured(data);
        }
      })
      .catch(() => {
        if (!cancelled) setFeatured(null);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  if (!featured) return null;
  if (hiddenEventId != null && String(featured.event_id) === String(hiddenEventId)) return null;

  const when = eventBannerWhen(featured, intl);

  return (
    <EventBannerFrame
      to={featured.path || `/events/${featured.event_id}`}
      ariaLabel={when ? `${featured.title} · ${when}` : featured.title}
      desktopImage={featured.desktop_image}
      mobileImage={featured.mobile_image}
      when={when}
    />
  );
};

export default FeaturedEventBanner;
