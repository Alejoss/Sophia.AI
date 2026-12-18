import { useContext, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { fetchSubscriptionBanner } from '../api/eventsApi';
import { AuthContext } from '../context/AuthContext';
import { formatEventWhen } from '../utils/dateUtils';
import { useDateLocales } from '../hooks/useDateLocales';
import CourseReminderBanner from './CourseReminderBanner';

const asBannerList = (data) => {
  if (Array.isArray(data)) return data.filter((banner) => banner?.event_id);
  if (data?.event_id) return [data];
  return [];
};

const courseCallToAction = (banner, t) => {
  if (!banner.has_course_page) return t('viewEventShort');
  if (banner.path === '/knowledge_path/funding') return t('card.viewFundingPage');
  return t('card.viewCoursePage');
};

export const useSubscriptionBanner = () => {
  const auth = useContext(AuthContext);
  const isAuthenticated = Boolean(auth?.authState?.isAuthenticated);
  const authInitialized = auth?.authInitialized !== false;
  const [banners, setBanners] = useState([]);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let cancelled = false;
    if (!authInitialized) {
      return undefined;
    }
    if (!isAuthenticated) {
      setBanners([]);
      setReady(true);
      return undefined;
    }
    setReady(false);
    fetchSubscriptionBanner()
      .then((data) => {
        if (!cancelled) setBanners(asBannerList(data));
      })
      .catch(() => {
        if (!cancelled) setBanners([]);
      })
      .finally(() => {
        if (!cancelled) setReady(true);
      });
    return () => {
      cancelled = true;
    };
  }, [authInitialized, isAuthenticated]);

  return { banners, banner: banners[0] || null, ready };
};

const SubscribedEventBanner = ({ banner }) => {
  const { t } = useTranslation('events');
  const { intl } = useDateLocales();
  if (!banner?.event_id) return null;

  const startLabel = banner.date_start
    ? formatEventWhen(banner.date_start, banner.date_start_has_time !== false, intl, { month: 'short' })
    : '';
  const enrolled = t('subscriptionBanner.enrolled', { title: banner.title || t('untitled') });
  const soon = banner.starts_soon
    ? [t('subscriptionBanner.startingSoon'), startLabel].filter(Boolean).join(' · ')
    : startLabel;
  const subtitle = banner.has_course_page
    ? [enrolled, soon].filter(Boolean).join(' · ')
    : soon;
  const funding = banner.path === '/knowledge_path/funding' || banner.landing_path === '/knowledge_path/funding';
  const kicker = banner.has_course_page
    ? t(funding ? 'card.fundingBannerKicker' : 'card.courseBannerKicker')
    : t('subscriptionBanner.kicker');
  const title = banner.has_course_page
    ? (banner.course_title || banner.title || t('untitled'))
    : (banner.title || t('untitled'));

  return (
    <CourseReminderBanner
      to={banner.path || `/events/${banner.event_id}`}
      kicker={kicker}
      title={title}
      subtitle={subtitle}
      actionLabel={courseCallToAction(banner, t)}
    />
  );
};

export default SubscribedEventBanner;
