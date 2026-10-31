import { useContentStore } from '../stores/content.store';
import { ContentModel } from '@lyvely-next/legacy-interface';

export const useSetContentMilestone = (content: ContentModel) => {
  const contentStore = useContentStore();
  const { setMilestone } = contentStore;

  return {
    setMilestone: (mid: string) => setMilestone(content, mid),
  };
};
