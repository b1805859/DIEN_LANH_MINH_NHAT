import { Module } from '@nestjs/common';
import { ChatController } from './chat.controller';
import { ChatKnowledgeLoaderService } from './chat-knowledge-loader.service';
import { ChatLlmService } from './chat-llm.service';
import { ChatService } from './chat.service';

@Module({
  controllers: [ChatController],
  providers: [ChatService, ChatKnowledgeLoaderService, ChatLlmService],
  exports: [ChatService],
})
export class ChatModule {}
