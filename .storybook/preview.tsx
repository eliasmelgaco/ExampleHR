import type { Preview } from "@storybook/nextjs";
import { QueryClientProvider } from "@tanstack/react-query";
import { makeQueryClient } from "@/lib/queryClient";

/**
 * Stories render against a story-tuned QueryClient (no background polling/retries)
 * so a story renders a single deterministic state. Per-state fixtures are seeded
 * by each story in later phases.
 */
const queryClient = makeQueryClient({ background: false });

const preview: Preview = {
  parameters: {
    controls: {
      matchers: { color: /(background|color)$/i, date: /Date$/i },
    },
  },
  decorators: [
    (Story) => (
      <QueryClientProvider client={queryClient}>
        <Story />
      </QueryClientProvider>
    ),
  ],
};

export default preview;
