import type {
  Comment, Discussion, DiscussionSummary, NewComment,
} from '@typings/discussion';
import { Answer } from '../answer';
import { HttpClient, HttpMethod } from '../http-client';
import {
  commentSchema, discussionSchema, removedSchema, summarySchema,
} from './discussion-schema';
import {
  serializeCommentToApi, serializeDiscussionToApi, serializeNewCommentToApi, serializeReadToApi,
  serializeSummaryToApi,
} from './discussion-serializer';

class DiscussionApi {
  constructor(private readonly http: HttpClient) {}

  async get(id: string): Promise<Answer<Discussion>> {
    const raw = await this.http.request(HttpMethod.Get, serializeDiscussionToApi(id));

    return Answer.parse(raw, discussionSchema);
  }

  async summary(id: string): Promise<Answer<DiscussionSummary>> {
    const raw = await this.http.request(HttpMethod.Get, serializeSummaryToApi(id));

    return Answer.parse(raw, summarySchema);
  }

  async post(id: string, comment: NewComment): Promise<Answer<Comment>> {
    const body = serializeNewCommentToApi(comment);
    const raw = await this.http.request(HttpMethod.Post, serializeDiscussionToApi(id), body);

    return Answer.parse(raw, commentSchema);
  }

  async read(id: string, comment: string): Promise<Answer<DiscussionSummary>> {
    const raw = await this.http.request(HttpMethod.Post, serializeReadToApi(id), { comment });

    return Answer.parse(raw, summarySchema);
  }

  async remove(id: string, comment: string): Promise<Answer<object>> {
    const raw = await this.http.request(HttpMethod.Delete, serializeCommentToApi(id, comment));

    return Answer.parse(raw, removedSchema);
  }
}

export default DiscussionApi;
