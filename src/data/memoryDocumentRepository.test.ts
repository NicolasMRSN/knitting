import { describeDocumentRepository } from './documentRepositoryContract'
import { MemoryDocumentRepository } from './memoryDocumentRepository'

describeDocumentRepository('mémoire', () => new MemoryDocumentRepository())
