import { ref } from 'vue';
import { ContentRequestFilter } from '@lyvely/legacy-interface';

const filter = ref(new ContentRequestFilter());

export const useContentStreamFilter = () => {
  return {
    filter,
  };
};
