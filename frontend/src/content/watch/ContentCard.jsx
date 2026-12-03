import ContentDisplay from '../ContentDisplay';

export default function ContentCard({
  item,
  watch,
  onOpenDetails,
  showTitle = true,
  showAuthor = true,
  topicId = null,
}) {
  return (
    <ContentDisplay
      content={item}
      variant="card"
      showAuthor={showAuthor}
      showTitle={showTitle}
      topicId={topicId}
      onOpen={() => watch.open(item)}
      onOpenDetails={() => onOpenDetails(item)}
    />
  );
}
