import { isEqual } from 'lodash-es';

/**
 * Finds and replaces an element of the given array with the given replacement, either by providing a condition or
 * property key used to compare an element with the replacement e.g. an id property.
 *
 * This function returns false in case an existing element was replaced, otherwise false.
 *
 * @param arr
 * @param replacement
 * @param condition
 * @param pushIfNotExist
 * @returns boolean true if element was replaced, otherwise false
 */
export function findAndReplace<T>(
  arr: T[],
  replacement: T,
  condition: keyof T | ((element: T) => boolean),
  pushIfNotExist = false
): boolean {
  const check =
    typeof condition === 'function'
      ? condition
      : (element: T) => isEqual(element[condition as keyof T], replacement[condition as keyof T]);
  const index = arr.findIndex(check);
  if (index !== -1) {
    arr[index] = replacement;
    return true;
  } else if (pushIfNotExist) {
    arr.push(replacement);
  }

  return false;
}

/**
 * Finds and removes an element from an array based on a condition or function.
 *
 * @param arr - The array to search and remove elements from.
 * @param toRemove - The element or function that specifies what to remove.
 * @param condition - Optional. The condition or function used to match elements for removal.
 * @returns `true` if an element was found and removed, `false` otherwise.
 */
export function findAndRemove<T>(
  arr: T[],
  toRemove: T | ((element: T) => boolean),
  condition?: keyof T | ((element: T) => boolean)
): boolean {
  const check =
    typeof toRemove === 'function'
      ? (toRemove as (element: T) => boolean)
      : typeof condition === 'function'
        ? (condition as (element: T) => boolean)
        : (element: T) => element[condition as keyof T] === toRemove[condition as keyof T];

  const index = arr.findIndex(check);

  if (index !== -1) {
    arr.splice(index, 1);
    return true;
  }

  return false;
}
