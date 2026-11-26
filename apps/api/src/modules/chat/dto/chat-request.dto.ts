import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsNumber,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import type { ChatDevice, ChatDiagnosticStep, ChatRole } from '../chat.types';

const CHAT_ROLES: ChatRole[] = ['user', 'assistant'];

const CHAT_DEVICES: ChatDevice[] = [
  'ac',
  'washer',
  'fridge',
  'plumbing',
  'water-dispenser',
  'water-heater',
];

const DIAGNOSTIC_STEPS: ChatDiagnosticStep[] = [
  'idle',
  'ac-airflow',
  'ac-outdoor',
  'ac-leak-source',
  'washer-drain-check',
  'washer-type',
  'fridge-compartments',
  'water-heater-type',
  'relocate-scope',
  'booking-collect-info',
];

const ALLOWED_IMAGE_DATA_URL = /^data:image\/(?:jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/;

export class ChatHistoryItemDto {
  @IsIn(CHAT_ROLES)
  role!: ChatRole;

  @Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MaxLength(2000)
  content!: string;
}

export class ChatSessionStateDto {
  @IsOptional()
  @IsIn(CHAT_DEVICES)
  device?: ChatDevice;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  serviceSlug?: string;

  @IsOptional()
  @IsString()
  @MaxLength(60)
  brand?: string;

  @IsOptional()
  @IsString()
  @MaxLength(60)
  applianceSubtype?: string;

  @IsOptional()
  @IsString()
  @MaxLength(32)
  errorCode?: string;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(16)
  @IsString({ each: true })
  @MaxLength(64, { each: true })
  symptoms?: string[];

  @IsOptional()
  @IsString()
  @MaxLength(80)
  district?: string;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(1)
  @Max(500)
  roomAreaM2?: number;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  customerName?: string;

  @IsOptional()
  @IsString()
  @MaxLength(24)
  customerPhone?: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  preferredTime?: string;

  @IsOptional()
  @IsIn(DIAGNOSTIC_STEPS)
  diagnosticStep?: ChatDiagnosticStep;

  @IsOptional()
  @IsBoolean()
  consultationSubmitted?: boolean;

  @IsOptional()
  @IsString()
  @MaxLength(24)
  submittedPhone?: string;
}

export class ChatRequestDto {
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(24)
  @ValidateNested({ each: true })
  @Type(() => ChatHistoryItemDto)
  messages!: ChatHistoryItemDto[];

  @IsOptional()
  @IsString()
  @MaxLength(7_200_000)
  @Matches(ALLOWED_IMAGE_DATA_URL, {
    message: 'Image must be a valid JPEG, PNG, or WebP base64 data URL.',
  })
  image?: string;

  @IsOptional()
  @Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MaxLength(200)
  pagePath?: string;

  @IsOptional()
  @ValidateNested()
  @Type(() => ChatSessionStateDto)
  session?: ChatSessionStateDto;
}
