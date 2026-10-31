import { Exclude, Expose } from 'class-transformer';
import { IsMongoId } from 'class-validator';
import { type PropertiesOf } from '@lyvely-next/legacy-common';

@Exclude()
export class SetMilestoneModel {
  @Expose()
  @IsMongoId()
  mid: string;

  constructor(data?: PropertiesOf<SetMilestoneModel>) {
    if (data?.mid) {
      this.mid = data.mid;
    }
  }
}
