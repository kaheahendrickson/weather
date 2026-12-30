import { IsString, MaxLength } from 'class-validator';
import { Trim } from '../trim.js';

export class SearchCitiesQuery {
  @Trim()
  @IsString()
  @MaxLength(100)
  q: string;
}
