import { IsInt, IsNotEmpty, IsOptional, IsString, MaxLength } from 'class-validator';
import { Trim } from '../trim.js';

export class AddLocationDto {
  @Trim()
  @IsNotEmpty({ message: 'Enter a city name.' })
  @IsString()
  @MaxLength(100, { message: 'Enter a city name of 100 characters or fewer.' })
  query: string;

  /** Set when the user picked a specific match. Otherwise the top match is used. */
  @IsOptional()
  @IsInt()
  placeId?: number;
}
