import { Devvit } from '@devvit/public-api';

Devvit.configure({
  redditAPI: true,
  redis: true,
});

// Devvit Post definition (Friend's domain - backend / Devvit container)
Devvit.addCustomPostType({
  name: 'Daily Derby',
  height: 'tall',
  render: (context) => {
    return (
      <vstack height="100%" width="100%" alignment="center middle" gap="medium">
        <text size="xlarge" weight="bold">🏇 Daily Derby</text>
        <text size="medium">A daily pixel-art horse race prediction game.</text>
        <button
          appearance="primary"
          onPress={() => {
            context.ui.webView.postMessage('daily-derby-view', {
              type: 'INIT',
            });
          }}
        >
          Open Race Card
        </button>
      </vstack>
    );
  },
});

export default Devvit;
