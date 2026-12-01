import { IsBoolean } from 'class-validator';

export class UpdateRegisteredDto {
  @IsBoolean()
  registered!: boolean;
}
