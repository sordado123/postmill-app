import { ArrayMaxSize, IsArray, IsString } from 'class-validator';

export class PromoteDraftsDto {
  // Bounded batch (audit channels M5): promotion validates and re-queues
  // each draft, so an unbounded id list is an unbounded work request.
  @IsArray()
  @ArrayMaxSize(100)
  @IsString({ each: true })
  postIds!: string[];
}
