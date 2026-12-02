import React from 'react';
import { Link } from '@mui/material';
import { splitTextWithLinks } from '../utils/linkifyText';

/**
 * Renders plain text and turns http(s) URLs into links that open in a new tab.
 * `<br>` tags are kept as line breaks, matching stored node descriptions.
 */
const LinkedText = ({ text }) => {
  const normalized = String(text ?? '').replace(/<br\s*\/?>/gi, '\n');
  const parts = splitTextWithLinks(normalized);

  return parts.map((part, index) => {
    if (part.type !== 'link') {
      return <React.Fragment key={index}>{part.value}</React.Fragment>;
    }

    return (
      <Link
        key={index}
        href={part.href}
        target="_blank"
        rel="noopener noreferrer"
        underline="always"
        color="primary"
        sx={{ overflowWrap: 'anywhere' }}
      >
        {part.value}
      </Link>
    );
  });
};

export default LinkedText;
