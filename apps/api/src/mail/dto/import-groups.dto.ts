import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsEmail,
  IsIn,
  IsNotEmpty,
  IsString,
  MaxLength,
  ValidateNested,
} from 'class-validator';
import { MAILBOX_TYPES, MailboxType } from './create-qq-group.dto';

export class ImportMailboxDto {
  @IsEmail()
  @MaxLength(100)
  email: string;

  @IsIn(MAILBOX_TYPES)
  mailboxType: MailboxType;
}

// 批量导入的一行：一个分组（通常是一个 QQ）+ 它的总授权码 + 它的邮箱。
// 授权码只在请求里出现，后端加密保存，绝不回显、不写日志。
export class ImportGroupItemDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(50)
  label: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  authCode: string;

  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(3)
  @ValidateNested({ each: true })
  @Type(() => ImportMailboxDto)
  mailboxes: ImportMailboxDto[];
}

export class ImportGroupsDto {
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(50)
  @ValidateNested({ each: true })
  @Type(() => ImportGroupItemDto)
  items: ImportGroupItemDto[];
}
